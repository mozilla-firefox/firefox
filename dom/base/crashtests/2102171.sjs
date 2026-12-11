const DELAY_MS = 300;

function handleRequest(request, response) {
  response.setHeader("Content-Type", "text/javascript", false);
  response.processAsync();

  const timer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
  timer.init(
    () => {
      response.write("");
      response.finish();
    },
    DELAY_MS,
    Ci.nsITimer.TYPE_ONE_SHOT
  );
}
