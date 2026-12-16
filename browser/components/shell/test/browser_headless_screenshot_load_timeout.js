/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const BASE =
  "http://mochi.test:8888/browser/browser/components/shell/test/headless_hang.sjs";
const PREFS = { "browser.shell.screenshot.loadTimeoutMs": 2000 };

add_task(async function test_page_never_finishes_loading() {
  await testFileCreationPositive(
    ["-url", BASE + "?partial", "-screenshot", screenshotPath],
    screenshotPath,
    PREFS
  );
});

add_task(async function test_page_never_starts_loading() {
  await testFileCreationNegative(
    ["-url", BASE, "-screenshot", screenshotPath],
    screenshotPath,
    PREFS
  );
});

add_task(async function test_error_page() {
  await testFileCreationNegative(
    ["-url", "http://127.0.0.1:1/", "-screenshot", screenshotPath],
    screenshotPath
  );
});
