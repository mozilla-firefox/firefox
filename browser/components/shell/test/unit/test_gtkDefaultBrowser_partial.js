/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_setup(async function () {
  await setUpDefaultHandlers({ http: "us", https: "other" });
});

add_task(function test_isDefaultBrowser() {
  Assert.ok(
    !gnomeShellService().isDefaultBrowser(),
    "We're not the default browser when another app handles https"
  );
});

add_task(function test_isDefaultForScheme() {
  Assert.ok(gnomeShellService().isDefaultForScheme("http"), "Default for http");
  Assert.ok(
    !gnomeShellService().isDefaultForScheme("https"),
    "Not the default for https"
  );
});
