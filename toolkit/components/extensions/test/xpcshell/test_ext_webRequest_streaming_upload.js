"use strict";

// Checks how webRequest interacts with fetch() streaming uploads (a
// ReadableStream body with duplex: "half"). The upload stream of such a request
// is a pipe that cannot be rewound, so webRequest must never read from it.

const { NodeHTTP2Server } = ChromeUtils.importESModule(
  "resource://testing-common/NodeServer.sys.mjs"
);

// Replies with what the server received, and keeps track of every request
// that reached it. Runs in the node server.
/* eslint-disable no-undef, mozilla/balanced-listeners */
const ECHO_HANDLER = function echoHandler(req, resp) {
  global.requests = global.requests || [];
  global.requests.push(req.url);
  const chunks = [];
  req.on("data", c => chunks.push(c));
  req.on("end", () => {
    resp.writeHead(200, { "Content-Type": "application/json" });
    resp.end(
      JSON.stringify({
        body: Buffer.concat(chunks).toString(),
        header: req.headers["x-ext"] || null,
      })
    );
  });
};
/* eslint-enable no-undef, mozilla/balanced-listeners */

// Enqueued upfront, so the body is already waiting in the upload pipe by the
// time the webRequest listeners run.
const CHUNKS = ["a".repeat(16384), "b".repeat(16384), "c".repeat(16384)];
const EXPECTED_BODY = CHUNKS.join("");

let gServer;
let gOrigin;
let gContentPage;
let gExtension;

// Runs in the content page.
function contentUpload(url, chunks) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return fetch(url, { method: "POST", body, duplex: "half" }).then(
    async resp =>
      JSON.stringify({
        status: resp.status,
        echo: JSON.parse(await resp.text()),
      }),
    e => JSON.stringify({ error: e.name })
  );
}

async function upload(mode) {
  const result = await gContentPage.spawn(
    [`${gOrigin}/echo?${mode}`, CHUNKS, `(${contentUpload})`],
    async (url, chunks, src) => {
      const win = this.content.wrappedJSObject;
      return win.eval(src)(url, Cu.cloneInto(chunks, win));
    }
  );
  return JSON.parse(result);
}

function assertBodyIntact(result, mode) {
  Assert.equal(result.status, 200, `${mode}: status`);
  Assert.equal(
    result.echo.body.length,
    EXPECTED_BODY.length,
    `${mode}: the server received the whole body`
  );
  const unaltered = result.echo.body === EXPECTED_BODY;
  Assert.ok(unaltered, `${mode}: the server received the body unaltered`);
}

async function getServerRequests() {
  return gServer.execute("global.requests || []");
}

function background() {
  const report = (event, details) =>
    browser.test.sendMessage(event, {
      url: details.url,
      method: details.method,
      error: details.error,
      requestBody: details.requestBody,
    });

  // Keeps the request suspended until the test sends "resume".
  let resume = null;
  browser.test.onMessage.addListener(msg => {
    if (msg == "resume") {
      browser.test.assertTrue(!!resume, "a request is suspended");
      const resolve = resume;
      resume = null;
      resolve();
    }
  });
  const waitForResume = () => {
    browser.test.assertEq(null, resume, "no other request is suspended");
    const promise = new Promise(resolve => {
      resume = resolve;
    });
    browser.test.sendMessage("suspended");
    return promise;
  };

  browser.webRequest.onBeforeRequest.addListener(
    details => report("requestBody", details),
    { urls: ["*://*/echo?requestBody"] },
    ["requestBody"]
  );

  browser.webRequest.onBeforeRequest.addListener(
    async details => {
      report("requestBody", details);
      await waitForResume();
      return {};
    },
    { urls: ["*://*/echo?blockingRequestBody"] },
    ["blocking", "requestBody"]
  );

  browser.webRequest.onBeforeRequest.addListener(
    async () => {
      await waitForResume();
      return {};
    },
    { urls: ["*://*/echo?suspend"] },
    ["blocking"]
  );

  browser.webRequest.onBeforeRequest.addListener(
    () => ({ cancel: true }),
    { urls: ["*://*/echo?cancel"] },
    ["blocking"]
  );

  browser.webRequest.onBeforeRequest.addListener(
    details => ({
      redirectUrl: details.url.replace("?redirect", "?redirected"),
    }),
    { urls: ["*://*/echo?redirect"] },
    ["blocking"]
  );

  browser.webRequest.onBeforeSendHeaders.addListener(
    async details => {
      await waitForResume();
      details.requestHeaders.push({ name: "X-Ext", value: "added" });
      return { requestHeaders: details.requestHeaders };
    },
    { urls: ["*://*/echo?headers"] },
    ["blocking", "requestHeaders"]
  );

  browser.webRequest.onCompleted.addListener(
    details => report("completed", details),
    { urls: ["*://*/echo*"] }
  );
  browser.webRequest.onErrorOccurred.addListener(
    details => report("error", details),
    { urls: ["*://*/echo*"] }
  );
}

add_setup(async function setup() {
  do_get_profile();
  Services.prefs.setBoolPref("dom.fetch.streaming_upload", true);

  gServer = new NodeHTTP2Server();
  await gServer.start();
  registerCleanupFunction(async () => {
    await gServer.stop();
    Services.prefs.clearUserPref("dom.fetch.streaming_upload");
  });
  await gServer.registerPathHandler("/echo", ECHO_HANDLER);
  await gServer.registerPathHandler("/", (req, resp) => {
    resp.writeHead(200, { "Content-Type": "text/html" });
    resp.end("<!DOCTYPE html><title>streaming upload</title>");
  });
  gOrigin = gServer.origin();

  gExtension = ExtensionTestUtils.loadExtension({
    manifest: {
      permissions: ["webRequest", "webRequestBlocking", "<all_urls>"],
    },
    background,
  });
  await gExtension.startup();
  registerCleanupFunction(() => gExtension.unload());

  gContentPage = await ExtensionTestUtils.loadContentPage(`${gOrigin}/`);
  registerCleanupFunction(() => gContentPage.close());
});

// Uploads while a blocking listener keeps the request suspended.
async function uploadWhileSuspended(mode) {
  const uploaded = upload(mode);
  await gExtension.awaitMessage("suspended");
  gExtension.sendMessage("resume");
  return uploaded;
}

// Asking for the request body must neither consume the upload nor expose a
// partial copy of it: the body does not exist yet when onBeforeRequest fires.
async function checkRequestBody(mode, { blocking }) {
  const result = blocking
    ? await uploadWhileSuspended(mode)
    : await upload(mode);
  const details = await gExtension.awaitMessage("requestBody");
  info(`${mode}: requestBody=${JSON.stringify(details.requestBody)}`);
  assertBodyIntact(result, mode);

  Assert.ok(
    !details.requestBody?.raw,
    `${mode}: no raw upload data is reported`
  );
  Assert.ok(
    !details.requestBody?.formData,
    `${mode}: no form data is reported`
  );
  Assert.equal(
    details.requestBody?.error,
    "The request body is streamed and cannot be read",
    `${mode}: the request body is reported as unavailable`
  );

  const completed = await gExtension.awaitMessage("completed");
  Assert.equal(completed.url, `${gOrigin}/echo?${mode}`, `${mode}: completed`);
}

add_task(async function test_requestBody() {
  await checkRequestBody("requestBody", { blocking: false });
});

add_task(async function test_blocking_requestBody() {
  await checkRequestBody("blockingRequestBody", { blocking: true });
});

// The remaining tasks check that the other ways webRequest interferes with a
// request still work, and don't lose or corrupt the streamed body.

// Suspending the channel delays the upload; the queued body must still be sent.
add_task(async function test_suspended_in_onBeforeRequest() {
  const result = await uploadWhileSuspended("suspend");
  assertBodyIntact(result, "suspend");
  const completed = await gExtension.awaitMessage("completed");
  Assert.equal(completed.method, "POST", "completed POST request");
});

// Modifying the request headers must not drop or replace the upload stream.
add_task(async function test_modified_request_headers() {
  const result = await uploadWhileSuspended("headers");
  assertBodyIntact(result, "headers");
  Assert.equal(result.echo.header, "added", "the added header was sent");
  await gExtension.awaitMessage("completed");
});

// Cancelling must reject the fetch without sending any of the body.
add_task(async function test_cancel() {
  const requestsBefore = (await getServerRequests()).length;
  const result = await upload("cancel");
  Assert.equal(result.error, "TypeError", "the cancelled fetch rejects");

  const error = await gExtension.awaitMessage("error");
  Assert.equal(error.url, `${gOrigin}/echo?cancel`, "onErrorOccurred url");
  Assert.equal(error.error, "NS_ERROR_ABORT", "onErrorOccurred error");

  Assert.deepEqual(
    (await getServerRequests()).slice(requestsBefore),
    [],
    "the cancelled request never reached the server"
  );
});

// A body that is a stream cannot be replayed, so it can't follow a redirect
// that preserves the method.
add_task(async function test_redirect() {
  const requestsBefore = (await getServerRequests()).length;
  const result = await upload("redirect");
  Assert.equal(result.error, "TypeError", "the redirected fetch rejects");

  const error = await gExtension.awaitMessage("error");
  info(`onErrorOccurred: ${JSON.stringify(error)}`);
  Assert.equal(
    error.url,
    `${gOrigin}/echo?redirected`,
    "the error is reported for the redirect target"
  );

  Assert.deepEqual(
    (await getServerRequests()).slice(requestsBefore),
    [],
    "neither the original nor the redirect target received the request"
  );
});
