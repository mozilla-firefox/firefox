"use strict";

function handleRequest(request, response) {
  response.setHeader("Cache-Control", "no-cache", false);

  let query = request.queryString;
  // The control request starts a new test run.
  let hits = query == "control" ? [] : JSON.parse(getState("hits") || "[]");
  if (query == "query") {
    response.setHeader("Content-Type", "application/json", false);
    response.write(JSON.stringify(hits));
    return;
  }

  hits.push(query);
  setState("hits", JSON.stringify(hits));

  if (query == "EventSource") {
    response.setHeader("Content-Type", "text/event-stream", false);
    response.write("data: hello\n\n");
    return;
  }
  response.setHeader("Content-Type", "text/plain", false);
  response.write("hello");
}
