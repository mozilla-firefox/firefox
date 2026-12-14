const DELAY_MS = 300;

var gTimer = null;

function handleRequest(request, response) {
  response.setHeader("Content-Type", "text/javascript", false);
  response.processAsync();

  gTimer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
  gTimer.init(
    () => {
      response.write("");
      response.finish();
    },
    DELAY_MS,
    Ci.nsITimer.TYPE_ONE_SHOT
  );
}
