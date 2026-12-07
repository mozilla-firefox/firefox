/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// A host in network.automatic-ntlm-auth.trusted-uris authenticates with the
// logged-in user's credentials without prompting, and every other host prompts
// before any NTLM message is sent. Each outcome is checked against every URL
// shape, so that credentials in the URL cannot change which identity is used.

"use strict";

const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);

// Empty userinfo included so that the plain case goes through the same table.
const URL_SHAPES = ["", "a@", "urluser:urlpass@", ":urlpass@"];

const PROMPTED = {
  domain: "TESTDOMAIN",
  username: "testuser",
  password: "testpass",
};

const NTLM_TYPE1_PREFIX = "NTLM TlRMTVNTUAABAAAA";
const NTLM_TYPE2_PREFIX = "NTLM TlRMTVNTUAACAAAA";
const NTLM_TYPE3_PREFIX = "NTLM TlRMTVNTUAADAAAA";

// Negotiates extended session security, as Windows no longer answers an NTLMv1
// challenge.
const NTLM_CHALLENGE =
  NTLM_TYPE2_PREFIX +
  "DAAMADAAAAABAokAASNFZ4mrze8AAAAAAAAAAGIAYgA8AAAAR" +
  "ABPAE0AQQBJAE4AAgAMAEQATwBNAEEASQBOAAEADABTAEUAUg" +
  "BWAEUAUgAEABQAZABvAG0AYQBpAG4ALgBjAG8AbQADACIAcwB" +
  "lAHIAdgBlAHIALgBkAG8AbQBhAGkAbgAuAGMAbwBtAAAAAAA=";

let httpserver = null;
let requests = [];
let promptCount = 0;

// When true the server answers a type 1 with a real challenge, so the exchange
// runs to a type 3. When false it accepts the type 1, which is all that can be
// asserted for the logged-in user's credentials: answering a challenge with
// those needs a usable ambient NTLM secret, which a machine that is not domain
// joined does not have.
let gSendChallenge = false;

// Credentials the prompt supplies, or null to dismiss it.
let gPromptCredentials = null;

// Pulls the identity out of an NTLM type 3. The security buffers are
// (length, maxLength, offset) triples of a uint16, uint16 and uint32, and the
// payload strings are UTF-16LE.
function parseType3(header) {
  let raw = atob(header.substring("NTLM ".length));
  let u16 = i => raw.charCodeAt(i) | (raw.charCodeAt(i + 1) << 8);
  let u32 = i => u16(i) + u16(i + 2) * 0x10000;
  function stringField(lengthAt, offsetAt) {
    let length = u16(lengthAt);
    let offset = u32(offsetAt);
    let out = "";
    for (let i = 0; i < length; i += 2) {
      out += String.fromCharCode(u16(offset + i));
    }
    return out;
  }
  return {
    domain: stringField(28, 32),
    user: stringField(36, 40),
    workstation: stringField(44, 48),
  };
}

// A type 1 carries the machine's NetBIOS domain and name, but only when the
// negotiate flags say they are supplied, which SSPI does for the logged-in
// user's credentials and not for an explicit identity. Unlike the type 3 these
// are in the OEM charset, one byte per character.
function parseType1(header) {
  let raw = atob(header.substring("NTLM ".length));
  let u16 = i => raw.charCodeAt(i) | (raw.charCodeAt(i + 1) << 8);
  let u32 = i => u16(i) + u16(i + 2) * 0x10000;
  function oemField(lengthAt, offsetAt) {
    let length = u16(lengthAt);
    return raw.substring(u32(offsetAt), u32(offsetAt) + length);
  }
  return {
    domain: oemField(16, 20),
    workstation: oemField(24, 28),
  };
}

// Reports what identity actually reached the server, which is the thing these
// tests are ultimately about.
function logIdentity(authorization) {
  if (authorization.startsWith(NTLM_TYPE1_PREFIX)) {
    // A type 1 has no username field at all, only these two, so the account
    // being authenticated as is not knowable until the type 3.
    let { domain, workstation } = parseType1(authorization);
    info(
      `server saw type 1 (carries no username): domain=[${domain}] ` +
        `workstation=[${workstation}]` +
        (domain || workstation ? "" : " -- machine identity not disclosed")
    );
    return;
  }
  if (authorization.startsWith(NTLM_TYPE3_PREFIX)) {
    let { domain, user, workstation } = parseType3(authorization);
    info(
      `server saw type 3: domain=[${domain}] user=[${user}] ` +
        `workstation=[${workstation}]`
    );
    return;
  }
  info(`server saw an unrecognised token: ${authorization}`);
}

function authHandler(metadata, response) {
  let authorization = metadata.hasHeader("Authorization")
    ? metadata.getHeader("Authorization")
    : null;
  requests.push(authorization);

  if (!authorization) {
    response.setStatusLine(metadata.httpVersion, 401, "Unauthorized");
    response.setHeader("WWW-Authenticate", "NTLM", false);
    return;
  }

  logIdentity(authorization);

  if (gSendChallenge && authorization.startsWith(NTLM_TYPE1_PREFIX)) {
    response.setStatusLine(metadata.httpVersion, 401, "Unauthorized");
    response.setHeader("WWW-Authenticate", NTLM_CHALLENGE, false);
    return;
  }

  response.setStatusLine(metadata.httpVersion, 200, "OK");
  response.write("authenticated");
}

function Cancelable(onCancel) {
  this.onCancel = onCancel;
}
Cancelable.prototype = {
  QueryInterface: ChromeUtils.generateQI(["nsICancelable"]),
  cancel() {
    this.onCancel();
  },
};

// nsHttpChannelAuthProvider::PromptForIdentity tries AsyncPromptAuth first and
// only falls back to PromptAuth if it fails, so the async form is the one the
// browser actually uses and the one that has to be implemented here. Throwing
// from it would also count every ask twice, once per method.
function AuthPrompt() {}
AuthPrompt.prototype = {
  QueryInterface: ChromeUtils.generateQI(["nsIAuthPrompt2"]),

  // Fills in authInfo and returns whether credentials were supplied. Shared so
  // that both prompt forms answer identically.
  answer(authInfo) {
    promptCount++;
    if (!gPromptCredentials) {
      return false;
    }
    authInfo.domain = gPromptCredentials.domain;
    authInfo.username = gPromptCredentials.username;
    authInfo.password = gPromptCredentials.password;
    return true;
  },

  promptAuth(channel, level, authInfo) {
    return this.answer(authInfo);
  },

  asyncPromptAuth(channel, callback, context, level, authInfo) {
    let settled = false;
    executeSoon(() => {
      if (settled) {
        return;
      }
      settled = true;
      if (this.answer(authInfo)) {
        callback.onAuthAvailable(context, authInfo);
      } else {
        callback.onAuthCancelled(context, true);
      }
    });
    return new Cancelable(() => {
      if (!settled) {
        settled = true;
        // Not the user's doing, so userCancel is false.
        callback.onAuthCancelled(context, false);
      }
    });
  },
};

function Requestor() {}
Requestor.prototype = {
  QueryInterface: ChromeUtils.generateQI(["nsIInterfaceRequestor"]),
  getInterface(iid) {
    if (iid.equals(Ci.nsIAuthPrompt2)) {
      if (!this.prompt) {
        this.prompt = new AuthPrompt();
      }
      return this.prompt;
    }
    throw Components.Exception("", Cr.NS_ERROR_NO_INTERFACE);
  },
  prompt: null,
};

function openChannel(userinfo) {
  let url = `http://${userinfo}localhost:${httpserver.identity.primaryPort}/ntlm`;
  let principal = Services.scriptSecurityManager.createContentPrincipal(
    Services.io.newURI(url),
    {}
  );
  let chan = NetUtil.newChannel({
    uri: url,
    loadingPrincipal: principal,
    securityFlags: Ci.nsILoadInfo.SEC_REQUIRE_SAME_ORIGIN_INHERITS_SEC_CONTEXT,
    contentPolicyType: Ci.nsIContentPolicy.TYPE_OTHER,
  }).QueryInterface(Ci.nsIHttpChannel);
  chan.notificationCallbacks = new Requestor();
  return new Promise(resolve => {
    chan.asyncOpen(
      new ChannelListener(req => resolve(req), null, CL_ALLOW_UNKNOWN_CL)
    );
  });
}

// Forgets what the server and the prompt saw, without touching the auth cache.
function clearObservations() {
  requests = [];
  promptCount = 0;
}

function reset() {
  clearObservations();
  Cc["@mozilla.org/network/http-auth-manager;1"]
    .getService(Ci.nsIHttpAuthManager)
    .clearAll();
}

function status(request) {
  return request.QueryInterface(Ci.nsIHttpChannel).responseStatus;
}

function sentMessage(prefix) {
  return requests.find(header => header && header.startsWith(prefix));
}

add_setup(async function setup() {
  // Allow prompting, so that a missing prompt means the code decided not to
  // ask rather than that the prompt was suppressed.
  Services.prefs.setIntPref("network.auth.subresource-http-auth-allow", 2);

  httpserver = new HttpServer();
  httpserver.registerPathHandler("/ntlm", authHandler);
  httpserver.start(-1);

  registerCleanupFunction(async () => {
    Services.prefs.clearUserPref("network.auth.subresource-http-auth-allow");
    Services.prefs.clearUserPref("network.automatic-ntlm-auth.trusted-uris");
    await httpserver.stop();
  });
});

// A listed host authenticates with the logged-in user's credentials and is never
// asked, whatever the URL carries. This is the half of the rule that the fix
// must not break.
add_task(async function test_trusted_host_authenticates_without_prompting() {
  Services.prefs.setCharPref(
    "network.automatic-ntlm-auth.trusted-uris",
    "localhost"
  );
  // See gSendChallenge for why this stops short of a type 3.
  gSendChallenge = false;
  // Nothing may need the prompt, so make using it fatal to the assertions.
  gPromptCredentials = null;

  for (let userinfo of URL_SHAPES) {
    reset();
    let request = await openChannel(userinfo);

    Assert.ok(
      sentMessage(NTLM_TYPE1_PREFIX),
      `[${userinfo}] a type 1 message was sent`
    );
    Assert.equal(promptCount, 0, `[${userinfo}] without asking`);
    Assert.equal(
      status(request),
      200,
      `[${userinfo}] the request completed once the token was accepted`
    );
  }
});

// An unlisted host prompts, and credentials given at the prompt complete the
// exchange. The type 3 has to name the prompted account: if it named the
// logged-in user instead, the prompt would be decoration over an ambient-
// credential handshake.
add_task(async function test_prompted_credentials_complete_the_exchange() {
  Services.prefs.clearUserPref("network.automatic-ntlm-auth.trusted-uris");
  gSendChallenge = true;
  gPromptCredentials = PROMPTED;

  for (let userinfo of URL_SHAPES) {
    reset();
    let request = await openChannel(userinfo);

    Assert.equal(promptCount, 1, `[${userinfo}] the user was asked once`);
    Assert.ok(
      sentMessage(NTLM_TYPE1_PREFIX),
      `[${userinfo}] a type 1 message was sent`
    );
    let type3 = sentMessage(NTLM_TYPE3_PREFIX);
    Assert.ok(type3, `[${userinfo}] the challenge was answered`);
    Assert.equal(
      status(request),
      200,
      `[${userinfo}] authentication succeeded`
    );

    let identity = parseType3(type3);
    Assert.equal(
      identity.user,
      PROMPTED.username,
      `[${userinfo}] answered as the prompted user`
    );
    Assert.equal(
      identity.domain,
      PROMPTED.domain,
      `[${userinfo}] answered in the prompted domain`
    );
  }
});

// Having been given credentials once, a later request to the same host must
// reuse them from the auth cache rather than asking again. Without this the fix
// would turn every unlisted host into a prompt on every request.
add_task(async function test_second_request_reuses_prompted_credentials() {
  Services.prefs.clearUserPref("network.automatic-ntlm-auth.trusted-uris");
  gSendChallenge = true;
  gPromptCredentials = PROMPTED;

  reset();
  let first = await openChannel("");
  Assert.equal(promptCount, 1, "the first request asked once");
  Assert.equal(status(first), 200, "the first request authenticated");

  // Deliberately not reset(): the cache entry from the first request is the
  // thing under test.
  clearObservations();
  let second = await openChannel("");

  Assert.equal(promptCount, 0, "the second request did not ask again");
  Assert.equal(status(second), 200, "the second request authenticated");

  let type3 = sentMessage(NTLM_TYPE3_PREFIX);
  Assert.ok(type3, "the second request answered the challenge");
  let identity = parseType3(type3);
  Assert.equal(
    identity.user,
    PROMPTED.username,
    "reused the user from the first prompt"
  );
  Assert.equal(
    identity.domain,
    PROMPTED.domain,
    "reused the domain from the first prompt"
  );
});

// Dismissing the prompt has to end the exchange with nothing sent. Not merely
// no credentials: a type 1 alone carries the machine name and NetBIOS domain,
// so the check is that no Authorization header was produced at all.
add_task(async function test_dismissed_prompt_sends_nothing() {
  Services.prefs.clearUserPref("network.automatic-ntlm-auth.trusted-uris");
  gSendChallenge = true;
  gPromptCredentials = null;

  for (let userinfo of URL_SHAPES) {
    reset();
    let request = await openChannel(userinfo);

    Assert.equal(promptCount, 1, `[${userinfo}] the user was asked once`);
    Assert.deepEqual(
      requests,
      [null],
      `[${userinfo}] one unauthenticated request and nothing else`
    );
    Assert.equal(
      status(request),
      401,
      `[${userinfo}] authentication did not complete`
    );
  }
});
