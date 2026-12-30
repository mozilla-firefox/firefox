/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Serves a page whose JSON-LD is the query string, or no page without one.
function handleRequest(request, response) {
  if (!request.queryString) {
    response.setStatusLine(request.httpVersion, 204, "No Content");
    return;
  }
  response.setHeader("Content-Type", "text/html; charset=utf-8", false);
  response.write(`<!doctype html>
    <script type="application/ld+json">
      ${decodeURIComponent(request.queryString)}
    </script>`);
}
