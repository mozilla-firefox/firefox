/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

// ------------------------------------------------------------------------------
// Requirements
// ------------------------------------------------------------------------------

import rule from "../lib/rules/no-test-only-hooks.mjs";
import { RuleTester } from "eslint";

const ruleTester = new RuleTester();

// ------------------------------------------------------------------------------
// Tests
// ------------------------------------------------------------------------------

function invalidCode(code, name) {
  return {
    code,
    errors: [{ messageId: "testHook", data: { name } }],
  };
}

ruleTester.run("no-test-only-hooks", rule, {
  valid: [
    "function latestOnly() {}",
    "const forecast = 1;",
    "function beforeTest() {}",
    "let testing = true;",
    "class Store { contestOnline() {} }",
  ],
  invalid: [
    invalidCode(
      "export function _setClientForTesting() {}",
      "_setClientForTesting"
    ),
    invalidCode("const Store = { runNowForTesting() {} };", "runNowForTesting"),
    invalidCode("class Store { resetForTests() {} }", "resetForTests"),
    invalidCode("class Store { #fooForTest = 1; }", "fooForTest"),
    invalidCode("const Store = { testOnlyFlush() {} };", "testOnlyFlush"),
    invalidCode("let isTestOnly = false;", "isTestOnly"),
    invalidCode("function forTesting() {}", "forTesting"),
    invalidCode("Store._resetForTesting();", "_resetForTesting"),
  ],
});
