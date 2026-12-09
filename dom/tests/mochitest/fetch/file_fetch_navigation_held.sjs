// Holds responses open so that a test can keep a fetch or a navigation in
// flight.
//   ?page                  answers with an empty page.
//   ?no-content            answers with a 204.
//   ?hold=<id>&kind=<kind> answers once ?release=<id> is requested; kind
//                          "navigation" answers with a page, any other kind
//                          with a plain-text body.
//   ?wait=<id>             answers once ?hold=<id> has been requested.

// Global so that the timers aren't GCed, which would cancel them.
var timers = [];

function getHeld(id) {
  let held = null;
  getObjectState("fetch_navigation_held_" + id, x => {
    held = x && x.wrappedJSObject;
  });
  return held;
}

function waitFor(id, response) {
  if (getHeld(id)) {
    response.write("arrived");
    response.finish();
    return;
  }
  const timer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
  timers.push(timer);
  timer.initWithCallback(
    () => waitFor(id, response),
    50,
    Ci.nsITimer.TYPE_ONE_SHOT
  );
}

function release(id) {
  const held = getHeld(id);
  if (!held || held.released) {
    return;
  }
  held.released = true;
  const { response, kind } = held;
  try {
    if (kind == "navigation") {
      response.setHeader("Content-Type", "text/html", false);
      response.write("<!DOCTYPE html><body>Navigated</body>");
    } else {
      response.setHeader("Content-Type", "text/plain", false);
      response.write("body");
    }
    response.finish();
  } catch (e) {
    // The client may have cancelled the request already.
  }
}

function handleRequest(request, response) {
  const params = new URLSearchParams(request.queryString);
  response.setHeader("Cache-Control", "no-store", false);

  if (params.has("page")) {
    response.setHeader("Content-Type", "text/html", false);
    response.write("<!DOCTYPE html><body>Initial</body>");
  } else if (params.has("no-content")) {
    response.setStatusLine(request.httpVersion, 204, "No Content");
  } else if (params.has("hold")) {
    response.processAsync();
    const held = {
      response,
      kind: params.get("kind"),
      released: false,
      QueryInterface() {
        return this;
      },
    };
    held.wrappedJSObject = held;
    setObjectState("fetch_navigation_held_" + params.get("hold"), held);
  } else if (params.has("wait")) {
    response.processAsync();
    waitFor(params.get("wait"), response);
  } else if (params.has("release")) {
    release(params.get("release"));
    response.write("released");
  }
}
