/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests that a login the Rust bindings can't convert only fails itself when
 * logins are added in bulk with results, as the migration does.
 */

"use strict";

const { LoginManagerRustStorage } = ChromeUtils.importESModule(
  "resource://gre/modules/storage-rust.sys.mjs"
);

function loginWithNullOrigin() {
  const login = TestData.formLogin({ username: "no-origin" });
  login.origin = null;
  return login;
}

add_task(async function test_null_origin_fails_only_that_login() {
  const rustStore = new LoginManagerRustStorage();
  await rustStore.initialize();

  const results = await rustStore.addLoginsWithResultsAsync([
    TestData.formLogin({ origin: "https://a.example.com" }),
    loginWithNullOrigin(),
    TestData.formLogin({ origin: "https://b.example.com" }),
  ]);

  Assert.equal(results.length, 3, "one result per login");
  Assert.equal(results[0].login.origin, "https://a.example.com");
  Assert.equal(
    results[1].error?.message,
    "origin: null",
    "the login with a null origin fails"
  );
  Assert.equal(results[2].login.origin, "https://b.example.com");
  Assert.equal(
    await rustStore.countLoginsAsync("", "", ""),
    2,
    "the other logins are stored"
  );

  await rustStore.removeAllLoginsAsync();
});

add_task(async function test_batch_of_only_invalid_logins() {
  const rustStore = new LoginManagerRustStorage();
  await rustStore.initialize();

  const results = await rustStore.addLoginsWithResultsAsync([
    loginWithNullOrigin(),
  ]);

  Assert.deepEqual(
    results,
    [{ error: { message: "origin: null" } }],
    "the only login fails on its own"
  );
  Assert.equal(await rustStore.countLoginsAsync("", "", ""), 0);
});

add_task(async function test_null_origin_still_rejects_without_results() {
  const rustStore = new LoginManagerRustStorage();
  await rustStore.initialize();

  await Assert.rejects(
    rustStore.addLoginsAsync([loginWithNullOrigin()]),
    /origin: null/,
    "adding without results still rejects"
  );
  Assert.equal(await rustStore.countLoginsAsync("", "", ""), 0);
});
