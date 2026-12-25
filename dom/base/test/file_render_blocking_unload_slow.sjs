let gTimer;

function handleRequest(request, response) {
  const ms = parseInt(new URLSearchParams(request.queryString).get("ms"));
  response.processAsync();
  response.setHeader("Cache-Control", "no-store", false);
  response.setHeader("Content-Type", "text/plain", false);
  gTimer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
  gTimer.initWithCallback(
    () => {
      response.write("done");
      response.finish();
    },
    ms,
    Ci.nsITimer.TYPE_ONE_SHOT
  );
}
