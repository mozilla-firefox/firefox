"use strict";

function handleRequest(request, response) {
  response.setStatusLine(request.httpVersion, 200, "OK");
  response.setHeader("Content-Type", "text/html", false);
  response.setHeader("Cache-Control", "max-age=3600", false);
  response.write("<!DOCTYPE html><html><body>Cacheable page</body></html>");
}
