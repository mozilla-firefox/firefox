/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

function handleRequest(request, response) {
  const [action, id] = request.queryString.split("=");
  const key = `transform-layout-${id}`;
  response.setHeader("Cache-Control", "no-store", false);
  response.processAsync();

  switch (action) {
    case "stylesheet":
    case "wait":
      response.setHeader("Content-Type", "application/xml", false);
      response.write(
        action == "stylesheet"
          ? '<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"/>'
          : "<wait>during</wait>"
      );
      setObjectState(`${key}-wait`, response);
      getObjectState(`${key}-ready`, ready => {
        if (ready) {
          setObjectState(`${key}-ready`, null);
          ready.finish();
        }
      });
      break;
    case "ready":
      getObjectState(`${key}-wait`, wait => {
        if (wait) {
          response.finish();
        } else {
          setObjectState(`${key}-ready`, response);
        }
      });
      break;
    case "release":
      getObjectState(`${key}-wait`, wait => {
        if (wait) {
          setObjectState(`${key}-wait`, null);
          wait.finish();
        }
      });
      response.finish();
      break;
  }
}
