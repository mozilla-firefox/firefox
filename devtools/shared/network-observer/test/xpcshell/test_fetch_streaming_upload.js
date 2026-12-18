/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Check that the NetworkObserver does not take any of the body of a fetch()
// streaming upload (ReadableStream body with duplex: "half") away from the
// request, for HTTP/1.1, HTTP/2 and HTTP/3. Such a body can't be read without
// consuming it, so no request payload is reported for it. The upload is sent
// both from the parent process and from a content process, whose body reaches
// the parent through IPC, with and without upload throttling.

const { NodeHTTPServer, NodeHTTP2Server, HTTP3Server, BaseNodeServer } =
  ChromeUtils.importESModule("resource://testing-common/NodeServer.sys.mjs");
const { NetworkObserver } = ChromeUtils.importESModule(
  "resource://devtools/shared/network-observer/NetworkObserver.sys.mjs"
);
const { NetUtil } = ChromeUtils.importESModule(
  "resource://gre/modules/NetUtil.sys.mjs"
);
const { TestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/TestUtils.sys.mjs"
);
const { XPCShellContentUtils } = ChromeUtils.importESModule(
  "resource://testing-common/XPCShellContentUtils.sys.mjs"
);

XPCShellContentUtils.ensureInitialized(this);

const ECHO_HANDLER = function echoHandler(req, resp) {
  const chunks = [];
  req.on("data", c => chunks.push(c));
  req.on("end", () => {
    resp.writeHead(200, { "Content-Type": "application/octet-stream" });
    // eslint-disable-next-line no-undef
    resp.end(Buffer.concat(chunks));
  });
};

const PAGE_HANDLER = function pageHandler(req, resp) {
  resp.writeHead(200, { "Content-Type": "text/html" });
  resp.end("<!DOCTYPE html><title>streaming upload</title>");
};

// With `prefilled`, the whole body is enqueued upfront, so it is already
// waiting in the upload pipe when the request starts. Otherwise each chunk is
// produced from pull() while the request is in flight.
const UPLOAD_TESTS = [
  {
    name: "multiple chunks",
    chunks: ["alpha", "-", "beta", "-", "gamma"],
    prefilled: false,
  },
  {
    name: "large body across chunks",
    chunks: ["a".repeat(4096), "b".repeat(4096), "c".repeat(4096)],
    prefilled: false,
  },
  {
    name: "large prefilled body",
    chunks: ["d".repeat(4096), "e".repeat(4096), "f".repeat(4096)],
    prefilled: true,
  },
];

const THROTTLE_DATA = {
  latencyMean: 0,
  latencyMax: 0,
  downloadBPSMean: 0,
  downloadBPSMax: 0,
  uploadBPSMean: 1024 * 1024,
  uploadBPSMax: 1024 * 1024,
};

// Sends the upload and describes the outcome as a JSON string. Runs either in
// the parent process or, stringified, in a content page.
function sendUpload(url, chunks, prefilled) {
  let i = 0;
  const encoder = new TextEncoder();
  const body = new ReadableStream(
    prefilled
      ? {
          start(controller) {
            for (const chunk of chunks) {
              controller.enqueue(encoder.encode(chunk));
            }
            controller.close();
          },
        }
      : {
          async pull(controller) {
            await Promise.resolve();
            if (i >= chunks.length) {
              controller.close();
              return;
            }
            controller.enqueue(encoder.encode(chunks[i++]));
          },
        }
  );
  return fetch(url, { method: "POST", body, duplex: "half" }).then(
    async resp =>
      JSON.stringify({
        status: resp.status,
        receivedLength: resp.headers.get("x-data-received-length"),
        text: await resp.text(),
      }),
    e => JSON.stringify({ error: e.name })
  );
}

function createParentUploader() {
  return {
    label: "parent",
    async upload(url, chunks, prefilled) {
      return JSON.parse(await sendUpload(url, chunks, prefilled));
    },
    close() {},
  };
}

async function createContentUploader(pageUrl) {
  const page = await XPCShellContentUtils.loadContentPage(pageUrl, {
    remote: true,
  });
  return {
    label: "content",
    async upload(url, chunks, prefilled) {
      const result = await page.spawn(
        [url, chunks, prefilled, `(${sendUpload})`],
        async (_url, _chunks, _prefilled, src) => {
          const win = this.content.wrappedJSObject;
          return win.eval(src)(_url, Cu.cloneInto(_chunks, win), _prefilled);
        }
      );
      return JSON.parse(result);
    },
    close: () => page.close(),
  };
}

class NetworkEventOwner {
  postData = null;
  hasEventTimings = false;

  addRequestPostData(postData) {
    this.postData = postData;
  }
  addEventTimings() {
    this.hasEventTimings = true;
  }
  addCacheDetails() {}
  addRawHeaders() {}
  addResponseCache() {}
  addResponseContent() {}
  addResponseContentComplete() {}
  addResponseStart() {}
  addSecurityInfo() {}
  addServerTimings() {}
  addServiceWorkerTimings() {}
}

function observeNetworkEvents(url, { throttled = false } = {}) {
  const events = [];
  const networkObserver = new NetworkObserver({
    ignoreChannelFunction: channel => channel.URI.spec !== url,
    onNetworkEvent: () => {
      const owner = new NetworkEventOwner();
      events.push(owner);
      return owner;
    },
  });
  if (throttled) {
    networkObserver.setThrottleData(THROTTLE_DATA);
  }
  return { events, destroy: () => networkObserver.destroy() };
}

function checkEchoedBody(result, expected, desc) {
  Assert.equal(
    result.text.length,
    expected.length,
    `${desc}: server received the whole body`
  );
  const isUnaltered = result.text === expected;
  Assert.ok(isUnaltered, `${desc}: server received the body unaltered`);
}

// The http3server /post endpoint replies with the number of body bytes it
// received instead of echoing the body.
function checkReceivedLength(result, expected, desc) {
  Assert.equal(
    result.receivedLength,
    String(expected.length),
    `${desc}: server received the whole body`
  );
}

/**
 * Uploads each of the UPLOAD_TESTS, and checks that the server received it
 * whole and that the NetworkObserver reported no payload for it.
 *
 * @param {object} transport
 *        As returned by getHttp2Transport() or getHttp3Transport().
 * @param {object} options
 * @param {boolean} options.fromContent
 *        Whether to upload from a content process rather than the parent.
 * @param {boolean} options.throttled
 *        Whether the NetworkObserver throttles uploads.
 */
async function assertBodyIntact(transport, { fromContent, throttled }) {
  const uploader = fromContent
    ? await createContentUploader(`${transport.origin}/`)
    : createParentUploader();
  try {
    for (const { name, chunks, prefilled } of UPLOAD_TESTS) {
      const desc = `${transport.label}${throttled ? " throttled" : ""} from ${
        uploader.label
      }: ${name}`;
      info(desc);
      const expected = chunks.join("");
      const observer = observeNetworkEvents(transport.url, { throttled });
      try {
        const result = await uploader.upload(transport.url, chunks, prefilled);
        Assert.equal(result.status, 200, `${desc}: status`);
        transport.checkServer(result, expected, desc);

        await TestUtils.waitForCondition(
          () => observer.events.length && observer.events[0].hasEventTimings,
          `${desc}: wait for the request to complete`
        );
        Assert.equal(observer.events.length, 1, `${desc}: one network event`);
        Assert.equal(
          observer.events[0].postData,
          null,
          `${desc}: no request payload was reported`
        );
      } finally {
        observer.destroy();
      }
    }
  } finally {
    await uploader.close();
  }
}

let gHttp2Transport;
async function getHttp2Transport() {
  if (!gHttp2Transport) {
    const server = new NodeHTTP2Server();
    await server.start();
    registerCleanupFunction(() => server.stop());
    await server.registerPathHandler("/echo", ECHO_HANDLER);
    await server.registerPathHandler("/", PAGE_HANDLER);
    gHttp2Transport = {
      label: "HTTP/2",
      origin: server.origin(),
      url: `${server.origin()}/echo`,
      checkServer: checkEchoedBody,
    };
  }
  return gHttp2Transport;
}

function openChannel(url) {
  const channel = NetUtil.newChannel({
    uri: url,
    loadUsingSystemPrincipal: true,
  }).QueryInterface(Ci.nsIHttpChannel);
  return new Promise(resolve => {
    channel.asyncOpen({
      onStartRequest() {},
      onDataAvailable(request, stream, offset, count) {
        NetUtil.readInputStreamToString(stream, count);
      },
      onStopRequest(request) {
        resolve(request.QueryInterface(Ci.nsIHttpChannel));
      },
    });
  });
}

// Retry until the alt-svc mapping makes requests to the HTTPS origin use the
// HTTP/3 server.
async function waitForHttp3Route(origin, route) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const channel = await openChannel(`${origin}/`);
    let altUsed = null;
    try {
      altUsed = channel.getRequestHeader("Alt-Used");
    } catch {}
    if (altUsed == route) {
      return;
    }
  }
  throw new Error(`Requests were never routed to ${route}`);
}

let gHttp3Transport;
async function getHttp3Transport() {
  if (!gHttp3Transport) {
    const server = new HTTP3Server();
    await server.start(
      Services.env.get("MOZ_HTTP3_SERVER_PATH"),
      Services.env.get("MOZ_HTTP3_CERT_DB_PATH")
    );
    registerCleanupFunction(() => server.stop());
    await BaseNodeServer.installCert();

    const host = "foo.example.com";
    Services.prefs.setBoolPref("network.http.http3.enable", true);
    Services.prefs.setBoolPref("network.dns.disableIPv6", true);
    Services.prefs.setCharPref("network.dns.localDomains", host);
    Services.prefs.setCharPref(
      "network.http.http3.alt-svc-mapping-for-testing",
      `${host};h3=:${server.port()}`
    );
    registerCleanupFunction(() => {
      Services.prefs.clearUserPref("network.http.http3.enable");
      Services.prefs.clearUserPref("network.dns.disableIPv6");
      Services.prefs.clearUserPref("network.dns.localDomains");
      Services.prefs.clearUserPref(
        "network.http.http3.alt-svc-mapping-for-testing"
      );
    });

    const origin = `https://${host}`;
    await waitForHttp3Route(origin, `${host}:${server.port()}`);
    gHttp3Transport = {
      label: "HTTP/3",
      origin,
      url: `${origin}/post`,
      checkServer: checkReceivedLength,
    };
  }
  return gHttp3Transport;
}

// add_task() takes over its properties object, so each task needs its own.
const skipHttp3 = () => ({
  skip_if: () =>
    mozinfo.os == "android" ||
    !Services.env.get("MOZ_HTTP3_SERVER_PATH") ||
    !Services.env.get("MOZ_HTTP3_CERT_DB_PATH"),
});

add_setup(async function setup() {
  Services.prefs.setBoolPref("dom.fetch.streaming_upload", true);
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref("dom.fetch.streaming_upload");
  });
});

// Streaming uploads are refused over HTTP/1.x before anything is sent, so no
// payload must be reported.
add_task(async function test_http1() {
  const server = new NodeHTTPServer();
  await server.start();
  await server.registerPathHandler("/echo", ECHO_HANDLER);

  const url = `${server.origin()}/echo`;
  const observer = observeNetworkEvents(url);
  try {
    const result = await createParentUploader().upload(
      url,
      ["never", "arrives"],
      false
    );
    Assert.equal(result.error, "TypeError", "HTTP/1.1 upload is rejected");
    Assert.ok(
      observer.events.every(owner => owner.postData === null),
      "no request payload was reported"
    );
  } finally {
    observer.destroy();
    await server.stop();
  }
});

// Bodies that can be rewound are still reported.
add_task(async function test_http2_non_streaming_body() {
  const transport = await getHttp2Transport();
  const observer = observeNetworkEvents(transport.url);
  try {
    const resp = await fetch(transport.url, { method: "POST", body: "plain" });
    Assert.equal(await resp.text(), "plain", "server received the body");
    await TestUtils.waitForCondition(
      () => observer.events.length && observer.events[0].hasEventTimings,
      "wait for the request to complete"
    );
    Assert.equal(
      observer.events[0].postData?.text,
      "plain",
      "the request payload is reported"
    );
  } finally {
    observer.destroy();
  }
});

add_task(async function test_http2_parent() {
  await assertBodyIntact(await getHttp2Transport(), {
    fromContent: false,
    throttled: false,
  });
});

add_task(async function test_http2_parent_throttled() {
  await assertBodyIntact(await getHttp2Transport(), {
    fromContent: false,
    throttled: true,
  });
});

add_task(async function test_http2_content() {
  await assertBodyIntact(await getHttp2Transport(), {
    fromContent: true,
    throttled: false,
  });
});

add_task(async function test_http2_content_throttled() {
  await assertBodyIntact(await getHttp2Transport(), {
    fromContent: true,
    throttled: true,
  });
});

add_task(skipHttp3(), async function test_http3_parent() {
  await assertBodyIntact(await getHttp3Transport(), {
    fromContent: false,
    throttled: false,
  });
});

add_task(skipHttp3(), async function test_http3_parent_throttled() {
  await assertBodyIntact(await getHttp3Transport(), {
    fromContent: false,
    throttled: true,
  });
});

add_task(skipHttp3(), async function test_http3_content() {
  await assertBodyIntact(await getHttp3Transport(), {
    fromContent: true,
    throttled: false,
  });
});

add_task(skipHttp3(), async function test_http3_content_throttled() {
  await assertBodyIntact(await getHttp3Transport(), {
    fromContent: true,
    throttled: true,
  });
});
