// A 1x1 PNG image.
// Source: https://commons.wikimedia.org/wiki/File:1x1.png (Public Domain)
const IMAGE = atob(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABAQMAAAAl21bKAAAAA1BMVEUAA" +
    "ACnej3aAAAAAXRSTlMAQObYZgAAAApJREFUCNdjYAAAAAIAAeIhvDMAAAAASUVORK5CYII="
);

function handleRequest(aRequest, aResponse) {
  let params = new URLSearchParams(aRequest.queryString);
  aResponse.setStatusLine(aRequest.httpVersion, 200);
  aResponse.setHeader("Cache-Control", "no-store", false);

  if (params.has("set")) {
    aResponse.setHeader(
      "Set-Cookie",
      `${params.get("set")}=1; SameSite=None; Secure`,
      false
    );
    aResponse.write("OK");
    return;
  }

  let key = params.get("key");

  if (params.has("result")) {
    aResponse.write(getState(key));
    return;
  }

  setState(
    key,
    aRequest.hasHeader("Cookie") ? aRequest.getHeader("Cookie") : "<none>"
  );
  aResponse.setHeader("Content-Type", "image/png", false);
  aResponse.write(IMAGE);
}
