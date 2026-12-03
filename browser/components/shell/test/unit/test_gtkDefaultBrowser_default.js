/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_setup(async function () {
  await setUpDefaultHandlers({ http: "us", https: "us" });
});

add_task(function test_isDefaultBrowser() {
  Assert.ok(
    gnomeShellService().isDefaultBrowser(),
    "We're the default browser when we handle http and https"
  );
});

add_task(function test_isDefaultForScheme() {
  Assert.ok(gnomeShellService().isDefaultForScheme("http"), "Default for http");
  Assert.ok(
    gnomeShellService().isDefaultForScheme("https"),
    "Default for https"
  );
  Assert.ok(
    !gnomeShellService().isDefaultForScheme("mailto"),
    "Not the default for a scheme without a configured handler"
  );
});
