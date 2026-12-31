"use strict";

const { ROOT_KEY_CLASSES_ROOT, ROOT_KEY_CURRENT_USER, ROOT_KEY_LOCAL_MACHINE } =
  Ci.nsIWindowsRegKey;

add_task(function test_invalid_root() {
  let called = false;
  Assert.throws(
    () =>
      ChromeUtils.runInCriticalPolicySection(ROOT_KEY_CLASSES_ROOT, () => {
        called = true;
      }),
    e => e.result == Cr.NS_ERROR_INVALID_ARG,
    "Only machine and user policy have a critical section"
  );
  Assert.ok(!called, "The callback doesn't run for an invalid root");
});

add_task(function test_runs_callback() {
  for (let root of [ROOT_KEY_CURRENT_USER, ROOT_KEY_LOCAL_MACHINE]) {
    let called = false;
    Assert.ok(
      ChromeUtils.runInCriticalPolicySection(root, () => {
        called = true;
      }),
      "The section was acquired"
    );
    Assert.ok(called, "The callback ran synchronously");

    Assert.throws(
      () =>
        ChromeUtils.runInCriticalPolicySection(root, () => {
          throw new Error("from callback");
        }),
      /from callback/,
      "Exceptions from the callback propagate"
    );
  }
});
