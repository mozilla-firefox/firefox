/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/* import-globals-from head_channels.js */
/* import-globals-from head_cookies.js */

const {
  HTTP3Server: HeadHTTP3Server,
  NodeHTTP2Server: HeadNodeHTTP2Server,
  NodeHTTP2ProxyServer: HeadNodeHTTP2ProxyServer,
  startOnSharedPort: headStartOnSharedPort,
} = ChromeUtils.importESModule("resource://testing-common/NodeServer.sys.mjs");

const SERVER_PATH = Services.env.get("MOZ_HTTP3_SERVER_PATH");
const CERT_DB_PATH = Services.env.get("MOZ_HTTP3_CERT_DB_PATH");

async function with_http3_server(selectPort) {
  const server = new HeadHTTP3Server();
  const h3Port = await server.start(SERVER_PATH, CERT_DB_PATH);
  registerCleanupFunction(() => server.stop()); // returns a Promise; cleanup will await it
  return selectPort(server, h3Port);
}

async function create_h3_server() {
  return with_http3_server((_, h3Port) => h3Port);
}

// On Android the server can't be started on demand, so the one started by the
// harness on the host is exposed through the same interface as HTTP3Server.
function h3_server_from_env() {
  const env = name => () => Services.env.get(name);
  return {
    port: env("MOZHTTP3_PORT"),
    failed_port: env("MOZHTTP3_PORT_FAILED"),
    ech_port: env("MOZHTTP3_PORT_ECH"),
    ech_config: env("MOZHTTP3_ECH"),
    reverse_proxy_port: env("MOZHTTP3_PORT_PROXY"),
    no_response_port: env("MOZHTTP3_PORT_NO_RESPONSE"),
    masque_proxy_port: env("MOZHTTP3_PORT_MASQUE"),
  };
}

let gH3ServerPromise;

// Returns the test's own HTTP/3 server, started on first use and stopped at
// cleanup.
function get_h3_server() {
  if (mozinfo.os == "android") {
    return Promise.resolve(h3_server_from_env());
  }
  gH3ServerPromise ??= with_http3_server(server => server);
  return gH3ServerPromise;
}

// Starts an HTTP/2 server, stopped at cleanup. |handlers| maps each path to
// its handler, and defaults to answering "/" with a 200.
async function create_h2_server(
  handlers = {
    "/": (req, resp) => {
      resp.writeHead(200, {
        "Content-Type": "text/plain",
        "Content-Length": 2,
      });
      resp.end("ok");
    },
  }
) {
  // The server installs its CA cert, which needs a profile.
  do_get_profile();
  const server = new HeadNodeHTTP2Server();
  await server.start();
  registerCleanupFunction(() => server.stop());
  for (const [path, handler] of Object.entries(handlers)) {
    await server.registerPathHandler(path, handler);
  }
  return server;
}

// Also starts the HTTP/2 proxy that MASQUE falls back to, on the same port.
// `env` holds extra environment variables for the HTTP/3 server process.
async function create_masque_proxy_server(env = {}) {
  const server = new HeadHTTP3Server();
  const fallbackProxy = new HeadNodeHTTP2ProxyServer();
  const stop = async () => {
    await fallbackProxy.stop();
    await server.stop();
  };
  await headStartOnSharedPort(
    () => server.start(SERVER_PATH, CERT_DB_PATH, env),
    () => fallbackProxy.startWithoutProxyFilter(server.masque_proxy_port()),
    stop
  );
  registerCleanupFunction(stop);
  return { masqueProxyPort: server.masque_proxy_port() };
}

async function http3_setup_tests(http3version) {
  do_get_profile();

  let isAndroid = mozinfo.os == "android";
  let h3Port = (await get_h3_server()).port();

  Assert.notEqual(h3Port, null);
  Assert.notEqual(h3Port, "");

  let h3Route = "foo.example.com:" + h3Port;

  Services.prefs.setBoolPref("network.http.http3.enable", true);
  if (isAndroid) {
    const overrideService = Cc[
      "@mozilla.org/network/native-dns-override;1"
    ].getService(Ci.nsINativeDNSResolverOverride);
    // To connect to the http3Server running on the host, we need to set this
    // special IP address.
    overrideService.addIPOverride("foo.example.com", "10.0.2.2");
  } else {
    Services.prefs.setCharPref("network.dns.localDomains", "foo.example.com");
  }
  Services.prefs.setBoolPref("network.dns.disableIPv6", true);
  Services.prefs.setCharPref(
    "network.http.http3.alt-svc-mapping-for-testing",
    `foo.example.com;${http3version}=:${h3Port}`
  );

  let certdb = Cc["@mozilla.org/security/x509certdb;1"].getService(
    Ci.nsIX509CertDB
  );
  // `../unit/` so that unit_ipc tests can use as well
  addCertFromFile(certdb, "../unit/http2-ca.pem", "CTu,u,u");

  await setup_altsvc("https://foo.example.com/", h3Route, http3version);
  return h3Port;
}

function makeChan(uri) {
  let chan = NetUtil.newChannel({
    uri,
    loadUsingSystemPrincipal: true,
  }).QueryInterface(Ci.nsIHttpChannel);
  chan.loadFlags = Ci.nsIChannel.LOAD_INITIAL_DOCUMENT_URI;
  return chan;
}

let CheckHttp3Listener = function () {};

CheckHttp3Listener.prototype = {
  expectedRoute: "",
  http3version: "",

  onStartRequest: function testOnStartRequest() {},

  onDataAvailable: function testOnDataAvailable(request, stream, off, cnt) {
    read_stream(stream, cnt);
  },

  onStopRequest: function testOnStopRequest(request) {
    let routed = "NA";
    try {
      routed = request.getRequestHeader("Alt-Used");
    } catch (e) {}
    dump("routed is " + routed + "\n");

    if (routed == this.expectedRoute) {
      let httpVersion = "";
      try {
        httpVersion = request.protocolVersion;
      } catch (e) {}
      Assert.equal(httpVersion, this.http3version);
      this.finish(true);
    } else {
      dump("try again to get alt svc mapping\n");
      this.finish(false);
    }
  },
};

async function setup_altsvc(uri, expectedRoute, http3version) {
  let result = false;
  do {
    let chan = makeChan(uri);
    let listener = new CheckHttp3Listener();
    listener.expectedRoute = expectedRoute;
    listener.http3version = http3version;
    result = await altsvcSetupPromise(chan, listener);
    dump("results=" + result);
  } while (result === false);
}

function altsvcSetupPromise(chan, listener) {
  return new Promise(resolve => {
    function finish(result) {
      resolve(result);
    }
    listener.finish = finish;
    chan.asyncOpen(listener);
  });
}

function http3_clear_prefs() {
  Services.prefs.clearUserPref("network.http.http3.enable");
  Services.prefs.clearUserPref("network.dns.localDomains");
  Services.prefs.clearUserPref("network.dns.disableIPv6");
  Services.prefs.clearUserPref(
    "network.http.http3.alt-svc-mapping-for-testing"
  );
  Services.prefs.clearUserPref("network.http.http3.support_version1");
  dump("cleanup done\n");
}

async function cancelAllConnections() {
  Services.obs.notifyObservers(null, "net:cancel-all-connections");
  await sleep(1);
}

function openH3Channel(aFlags = CL_ALLOW_UNKNOWN_CL) {
  let chan = makeChan("https://foo.example.com/30");
  chan.loadFlags = Ci.nsIRequest.LOAD_BYPASS_CACHE;
  return channelOpenPromise(chan, aFlags);
}

async function openFreshH3Connection() {
  // As in test_http3_0rtt.js: close the existing h3 connection first.
  await cancelAllConnections();
  // Without Happy Eyeballs, an earlier failed h3 connection excludes the origin.
  Services.obs.notifyObservers(null, "network:reset-http3-excluded-list");
  let [req] = await openH3Channel();
  Assert.equal(req.protocolVersion, "h3");
}
