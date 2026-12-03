"use strict";

const BODY = "<html><head></head><body>held refresh</body></html>";

// The first request is answered, the following one is held, without sending
// anything, until ?release.
// ?arrived: long-polls, responding once a request is held.
// ?release: answers the held request and resets the state.
function handleRequest(aRequest, aResponse) {
  aResponse.setHeader("Cache-Control", "no-store", false);

  switch (aRequest.queryString) {
    case "arrived":
      if (getState("held") !== "1") {
        aResponse.processAsync();
        setObjectState("arrivedWaiter", aResponse);
      }
      return;
    case "release":
      getObjectState("heldResponse", held => {
        setObjectState("heldResponse", null);
        if (held) {
          held.write(BODY);
          held.finish();
        }
      });
      setState("served", "");
      setState("held", "");
      return;
  }

  aResponse.setStatusLine(aRequest.httpVersion, 200, "OK");
  aResponse.setHeader("Content-Type", "text/html", false);

  if (getState("served") !== "1") {
    setState("served", "1");
    aResponse.write(BODY);
    return;
  }

  aResponse.processAsync();
  setState("held", "1");
  setObjectState("heldResponse", aResponse);
  getObjectState("arrivedWaiter", waiter => {
    if (waiter) {
      setObjectState("arrivedWaiter", null);
      waiter.finish();
    }
  });
}
