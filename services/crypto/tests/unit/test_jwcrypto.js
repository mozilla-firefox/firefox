/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  jwcrypto: "moz-src:///services/crypto/modules/jwcrypto.sys.mjs",
});

// Enable logging from jwcrypto.sys.mjs.
Services.prefs.setStringPref("services.crypto.jwcrypto.log.level", "Debug");

const CURVES = ["P-256", "P-384"];

async function generateRemoteKey(namedCurve) {
  const remoteKey = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve },
    true,
    ["deriveBits"]
  );
  const remoteJWK = await crypto.subtle.exportKey("jwk", remoteKey.publicKey);
  delete remoteJWK.key_ops;
  return { remoteKey, remoteJWK };
}

function decodeJWEHeader(jwe) {
  const [header] = jwe.split(".");
  return JSON.parse(
    new TextDecoder().decode(
      ChromeUtils.base64URLDecode(header, { padding: "reject" })
    )
  );
}

add_task(async function test_jwe_roundtrip_ecdh_es_encryption() {
  for (const curve of CURVES) {
    const plaintext = crypto.getRandomValues(new Uint8Array(123));
    const { remoteKey, remoteJWK } = await generateRemoteKey(curve);
    const jwe = await jwcrypto.generateJWE(remoteJWK, plaintext);
    Assert.equal(decodeJWEHeader(jwe).epk.crv, curve);
    const decrypted = await jwcrypto.decryptJWE(jwe, remoteKey.privateKey);
    Assert.deepEqual(plaintext, decrypted, `Roundtrip on ${curve}`);
  }
});

add_task(async function test_jwe_header_includes_key_id() {
  const plaintext = crypto.getRandomValues(new Uint8Array(123));
  const { remoteJWK } = await generateRemoteKey("P-256");
  remoteJWK.kid = "key identifier";
  const jwe = await jwcrypto.generateJWE(remoteJWK, plaintext);
  Assert.equal(decodeJWEHeader(jwe).kid, "key identifier");
});

add_task(async function test_jwe_rejects_unsupported_curve() {
  const { remoteJWK } = await generateRemoteKey("P-521");
  await Assert.rejects(
    jwcrypto.generateJWE(remoteJWK, new Uint8Array(1)),
    /Unsupported curve: P-521/
  );
});

add_task(async function test_jwe_rejects_mismatched_epk_curve() {
  const { remoteJWK } = await generateRemoteKey("P-256");
  const { remoteKey: otherKey } = await generateRemoteKey("P-384");
  const jwe = await jwcrypto.generateJWE(remoteJWK, new Uint8Array(1));
  await Assert.rejects(
    jwcrypto.decryptJWE(jwe, otherKey.privateKey),
    /Ephemeral key curve does not match local key/
  );
});

// Decrypts a JWE by following RFC 7518 section 4.6 directly rather than via
// jwcrypto, because a round trip can't catch a mistake made identically when
// encrypting and decrypting, such as truncating the ECDH shared secret.
add_task(async function test_jwe_kdf_uses_full_shared_secret() {
  for (const curve of CURVES) {
    const plaintext = crypto.getRandomValues(new Uint8Array(42));
    const { remoteKey, remoteJWK } = await generateRemoteKey(curve);
    const jwe = await jwcrypto.generateJWE(remoteJWK, plaintext);
    const [encodedHeader, , iv, ciphertext, tag] = jwe.split(".");
    const header = decodeJWEHeader(jwe);

    const epk = await crypto.subtle.importKey(
      "jwk",
      header.epk,
      { name: "ECDH", namedCurve: curve },
      false,
      []
    );
    const z = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: "ECDH", public: epk },
        remoteKey.privateKey,
        null
      )
    );
    Assert.equal(z.length, curve == "P-256" ? 32 : 48);

    const otherInfo = new TextEncoder().encode(
      "\x00\x00\x00\x07A256GCM\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x01\x00"
    );
    const kdfInput = new Uint8Array([0, 0, 0, 1, ...z, ...otherInfo]);
    const cek = await crypto.subtle.importKey(
      "raw",
      await crypto.subtle.digest("SHA-256", kdfInput),
      { name: "AES-GCM" },
      false,
      ["decrypt"]
    );
    const decode = s =>
      new Uint8Array(ChromeUtils.base64URLDecode(s, { padding: "reject" }));
    const decrypted = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: decode(iv),
        additionalData: new TextEncoder().encode(encodedHeader),
        tagLength: 128,
      },
      cek,
      new Uint8Array([...decode(ciphertext), ...decode(tag)])
    );
    Assert.deepEqual(new Uint8Array(decrypted), plaintext, curve);
  }
});
