/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

// Never finishes the response. With "?partial" it first sends some content.
function handleRequest(request, response) {
  response.processAsync();
  if (request.queryString == "partial") {
    response.setHeader("Content-Type", "text/html", false);
    response.write("<!DOCTYPE html><body><h1>partial</h1>");
  }
}
