/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/* globals require, __dirname, Buffer, CertGenCode */

// Checks that TRR-only mode works when the DoH server's certificate requires
// an OCSP fetch. That fetch must use native DNS, otherwise it waits on the
// DoH connection it is validating and every TRR resolution fails.

const { CertGenCode: NodeCertGenCode, NodeHTTPServer } =
  ChromeUtils.importESModule("resource://testing-common/NodeServer.sys.mjs");

// Runs in the OCSP responder's node child, using CertGenCode's DER helpers.
class OCSPCode {
  static derGeneralizedTime(d) {
    const s = d
      .toISOString()
      .replace(/[-:T]/g, "")
      .replace(/\.\d+Z$/, "Z");
    return CertGenCode.derTLV(0x18, Buffer.from(s, "ascii"));
  }

  // Base64 DER authorityInformationAccess extension pointing to `url`.
  static aiaExtension(url) {
    return CertGenCode.derSeq(
      CertGenCode.derOID([1, 3, 6, 1, 5, 5, 7, 1, 1]),
      CertGenCode.derOctet(
        CertGenCode.derSeq(
          CertGenCode.derSeq(
            CertGenCode.derOID([1, 3, 6, 1, 5, 5, 7, 48, 1]),
            CertGenCode.derTLV(0x86, Buffer.from(url, "ascii"))
          )
        )
      )
    ).toString("base64");
  }

  // DER OCSPResponse (RFC 6960) saying that the cert with the given serial,
  // issued by the test CA, is good.
  static goodResponse(serialHex) {
    const nodeCrypto = require("crypto");
    const fs = require("fs");

    const caKey = nodeCrypto.createPrivateKey(
      fs.readFileSync(__dirname + "/http2-cert.key")
    );
    const caName = CertGenCode.commonName("HTTP2 Test CA");
    const caPublicKey = nodeCrypto
      .createPublicKey(caKey)
      .export({ type: "pkcs1", format: "der" });
    const sha1 = buf => nodeCrypto.createHash("sha1").update(buf).digest();

    const certID = CertGenCode.derSeq(
      CertGenCode.derSeq(
        CertGenCode.derOID([1, 3, 14, 3, 2, 26]),
        CertGenCode.derNull()
      ),
      CertGenCode.derOctet(sha1(caName)),
      CertGenCode.derOctet(sha1(caPublicKey)),
      CertGenCode.derTLV(0x02, Buffer.from(serialHex, "hex"))
    );
    const now = Date.now();
    const singleResponse = CertGenCode.derSeq(
      certID,
      Buffer.from([0x80, 0x00]), // certStatus good: [0] IMPLICIT NULL
      OCSPCode.derGeneralizedTime(new Date(now - 60 * 60 * 1000)),
      CertGenCode.derCtx(
        0,
        OCSPCode.derGeneralizedTime(new Date(now + 24 * 60 * 60 * 1000))
      )
    );
    const tbsResponseData = CertGenCode.derSeq(
      CertGenCode.derCtx(1, caName), // responderID byName
      OCSPCode.derGeneralizedTime(new Date(now)),
      CertGenCode.derSeq(singleResponse)
    );
    const basicResponse = CertGenCode.derSeq(
      tbsResponseData,
      CertGenCode.algSha256RSA(),
      CertGenCode.derBitStr(nodeCrypto.sign("sha256", tbsResponseData, caKey))
    );
    return CertGenCode.derSeq(
      CertGenCode.derTLV(0x0a, Buffer.from([0])), // successful
      CertGenCode.derCtx(
        0,
        CertGenCode.derSeq(
          CertGenCode.derOID([1, 3, 6, 1, 5, 5, 7, 48, 1, 1]),
          CertGenCode.derOctet(basicResponse)
        )
      )
    );
  }
}

add_setup(async function setup() {
  trr_test_setup();
  Services.prefs.setIntPref("security.OCSP.enabled", 1);
  Services.prefs.setBoolPref("security.OCSP.require", true);
  registerCleanupFunction(() => {
    trr_clear_prefs();
    Services.prefs.clearUserPref("security.OCSP.enabled");
    Services.prefs.clearUserPref("security.OCSP.require");
  });
});

add_task(async function test_trr_only_with_ocsp_required() {
  let ocspResponder = new NodeHTTPServer();
  await ocspResponder.start();
  registerCleanupFunction(async () => {
    await ocspResponder.stop();
  });
  await ocspResponder.execute(NodeCertGenCode);
  await ocspResponder.execute(OCSPCode);

  let trrServer = new TRRServer();
  // native-is-localhost makes the native resolver map this to localhost.
  let ocspURL = `http://ocsp.example.com:${ocspResponder.port()}/`;
  trrServer.extraCertExtensions = [
    await ocspResponder.execute(`OCSPCode.aiaExtension("${ocspURL}")`),
  ];
  await trrServer.start(0, ["foo.example.com"]);
  registerCleanupFunction(async () => {
    await trrServer.stop();
  });
  await trrServer.registerDoHAnswers("test.example.com", "A", {
    answers: [
      {
        name: "test.example.com",
        ttl: 55,
        type: "A",
        flush: false,
        data: "1.2.3.4",
      },
    ],
  });

  await ocspResponder.execute(
    `global.ocspResponse = OCSPCode.goodResponse("${trrServer.certSerial()}");
     global.ocspRequestCount = 0;`
  );
  // More than one connection to the DoH server may be validated, so answer
  // every OCSP request.
  await ocspResponder.registerPathHandler("/", (req, resp) => {
    global.ocspRequestCount++;
    resp.setHeader("Content-Type", "application/ocsp-response");
    resp.setHeader("Content-Length", global.ocspResponse.length);
    resp.writeHead(200);
    resp.end(global.ocspResponse);
  });

  Services.prefs.setCharPref(
    "network.trr.uri",
    `https://foo.example.com:${trrServer.port()}/dns-query`
  );
  Services.prefs.setIntPref("network.trr.mode", Ci.nsIDNSService.MODE_TRRONLY);

  await new TRRDNSListener("test.example.com", "1.2.3.4");
  Assert.greater(
    await ocspResponder.execute("global.ocspRequestCount"),
    0,
    "The DoH server certificate should have been checked with OCSP"
  );
});
