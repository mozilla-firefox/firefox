// This file tests async handling of a channel suspended in http-on-dispatching-transaction
"use strict";

const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);

let requestCount = 0;
function successResponseHandler(metadata, response) {
  const text = "success response";
  response.setHeader("Content-Type", "text/plain", false);
  if (metadata.hasHeader("X-Dispatching")) {
    response.setHeader("X-Echo", metadata.getHeader("X-Dispatching"), false);
  }
  response.bodyOutputStream.write(text, text.length);
  Assert.ok(true, "Received expected request.");
  requestCount++;
}

let authRequestCount = 0;
function authResponseHandler(metadata, response) {
  authRequestCount++;
  // "guest:guest"
  if (
    metadata.hasHeader("Authorization") &&
    metadata.getHeader("Authorization") == "Basic Z3Vlc3Q6Z3Vlc3Q="
  ) {
    const text = "authorized";
    response.setHeader("Content-Type", "text/plain", false);
    response.bodyOutputStream.write(text, text.length);
    return;
  }
  response.setStatusLine(metadata.httpVersion, 401, "Unauthorized");
  response.setHeader("WWW-Authenticate", 'Basic realm="secret"', false);
}

let baseUrl;
add_setup(async function setup() {
  Services.prefs.setBoolPref(
    "network.auth.non-web-content-triggered-resources-http-auth-allow",
    true
  );
  let httpServer = new HttpServer();
  httpServer.registerPathHandler("/", successResponseHandler);
  httpServer.registerPathHandler("/auth", authResponseHandler);
  httpServer.start(-1);

  baseUrl = `http://localhost:${httpServer.identity.primaryPort}/`;

  registerCleanupFunction(async () => {
    Services.prefs.clearUserPref(
      "network.auth.non-web-content-triggered-resources-http-auth-allow"
    );
    await httpServer.stop();
  });
});

// Calls |callback| on the |nth| notification matching |channel|, which is
// either a channel or a predicate.
function onDispatchingTransaction(callback, channel, nth = 1) {
  let matches =
    typeof channel == "function" ? channel : subject => subject == channel;
  let count = 0;
  Services.obs.addObserver(
    {
      observe(subject) {
        if (matches(subject.QueryInterface(Ci.nsIChannel))) {
          if (++count < nth) {
            return;
          }
          Services.obs.removeObserver(this, "http-on-dispatching-transaction");
          callback(subject.QueryInterface(Ci.nsIHttpChannel));
        }
      },
    },
    "http-on-dispatching-transaction"
  );
}

// Opens |chan| and resolves once it stopped. Waits an extra tick so that a
// second AsyncAbort, if any, shows up in stopNotifications.
async function openAndCountStops(chan) {
  let stopNotifications = 0;
  let observer = {
    observe(subject) {
      if (subject == chan) {
        stopNotifications++;
      }
    },
  };
  Services.obs.addObserver(observer, "http-on-stop-request");
  let listenerStops = 0;
  let status = await new Promise(resolve => {
    chan.asyncOpen(
      new SimpleChannelListener(req => {
        listenerStops++;
        resolve(req.status);
      })
    );
  });
  await new Promise(resolve => do_timeout(50, resolve));
  Services.obs.removeObserver(observer, "http-on-stop-request");
  equal(listenerStops, 1, "listener got OnStopRequest exactly once");
  return { status, stopNotifications };
}

function makeChan(path = "", method = "GET") {
  let chan = NetUtil.newChannel({
    uri: baseUrl + path,
    loadUsingSystemPrincipal: true,
  }).QueryInterface(Ci.nsIHttpChannel);
  chan.requestMethod = method;
  return chan;
}

class AuthPrompt2 {
  QueryInterface = ChromeUtils.generateQI(["nsIAuthPrompt2"]);
  promptAuth(channel, level, authInfo) {
    authInfo.username = "guest";
    authInfo.password = "guest";
    return true;
  }
  asyncPromptAuth() {
    throw Components.Exception("", Cr.NS_ERROR_NOT_IMPLEMENTED);
  }
}

class Requestor {
  QueryInterface = ChromeUtils.generateQI(["nsIInterfaceRequestor"]);
  getInterface(iid) {
    if (iid.equals(Ci.nsIAuthPrompt2)) {
      return new AuthPrompt2();
    }
    throw Components.Exception("", Cr.NS_ERROR_NO_INTERFACE);
  }
}

add_task(async function test_notification() {
  let initReqCount = requestCount;
  let chan = makeChan();
  let { promise: chanPromise, resolve: chanResolve } = Promise.withResolvers();
  await new Promise(resolve => {
    onDispatchingTransaction(resolve, chan);
    chan.asyncOpen(new SimpleChannelListener(chanResolve));
  });
  equal(requestCount, initReqCount);
  await chanPromise;
  equal(requestCount, initReqCount + 1);
});

add_task(async function test_suspend_resume() {
  let initReqCount = requestCount;
  let chan = makeChan();
  let { promise: notificationPromise, resolve: notificationResolve } =
    Promise.withResolvers();

  onDispatchingTransaction(ch => {
    ch.suspend();
    notificationResolve(ch);
  }, chan);
  let chanPromise = new Promise(resolve => {
    chan.asyncOpen(new SimpleChannelListener(resolve));
  });

  await notificationPromise;
  await new Promise(resolve => do_timeout(10, resolve));
  equal(requestCount, initReqCount);

  chan.resume();
  await chanPromise;
  equal(requestCount, initReqCount + 1);
});

add_task(async function test_modify_header() {
  for (let suspend of [false, true]) {
    let chan = makeChan();
    onDispatchingTransaction(ch => {
      ch.setRequestHeader("X-Dispatching", `suspend=${suspend}`, false);
      if (suspend) {
        ch.suspend();
        executeSoon(() => ch.resume());
      }
    }, chan);
    await new Promise(resolve => {
      chan.asyncOpen(new SimpleChannelListener(resolve));
    });
    equal(chan.getResponseHeader("X-Echo"), `suspend=${suspend}`);
  }
});

function cancel(ch) {
  ch.cancel(Cr.NS_ERROR_ABORT);
}

function suspendCancelResume(ch) {
  ch.suspend();
  ch.cancel(Cr.NS_ERROR_ABORT);
  executeSoon(() => ch.resume());
}

function addNamedTask(name, fn) {
  Object.defineProperty(fn, "name", { value: name });
  add_task(fn);
}

// GET opens a cache entry before the network is triggered; PUT skips the
// cache, so the notification is reached through a different call chain.
for (let method of ["GET", "PUT"]) {
  for (let action of [cancel, suspendCancelResume]) {
    addNamedTask(`test_${action.name}_${method}`, async function () {
      let initReqCount = requestCount;
      let chan = makeChan("", method);
      onDispatchingTransaction(action, chan);
      let { status, stopNotifications } = await openAndCountStops(chan);
      equal(requestCount, initReqCount);
      equal(status, Cr.NS_ERROR_ABORT);
      equal(stopNotifications, 1, "channel aborted exactly once");
    });
  }
}

// The second notification is for the auth retry after the 401. Without
// use_redirect_for_retries it is sent from DoAuthRetry on the same channel,
// otherwise from a new channel the original one redirects to.
for (let useRedirect of [false, true]) {
  for (let action of [cancel, suspendCancelResume]) {
    addNamedTask(
      `test_auth_retry_${action.name}_redirect_${useRedirect}`,
      async function () {
        Services.prefs.setBoolPref(
          "network.auth.use_redirect_for_retries",
          useRedirect
        );
        Cc["@mozilla.org/network/http-auth-manager;1"]
          .getService(Ci.nsIHttpAuthManager)
          .clearAll();
        let initAuthCount = authRequestCount;
        let chan = makeChan("auth");
        chan.notificationCallbacks = new Requestor();
        let notified = false;
        onDispatchingTransaction(
          ch => {
            notified = true;
            action(ch);
          },
          ch => ch.URI.spec == chan.URI.spec,
          2
        );
        let { status, stopNotifications } = await openAndCountStops(chan);
        Services.prefs.clearUserPref("network.auth.use_redirect_for_retries");
        ok(notified, "notified for the auth retry");
        equal(authRequestCount, initAuthCount + 1, "retry was not sent");
        equal(status, Cr.NS_ERROR_ABORT);
        if (!useRedirect) {
          equal(stopNotifications, 1, "channel aborted exactly once");
        }
      }
    );
  }
}
