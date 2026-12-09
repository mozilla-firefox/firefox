/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

import rule from "../lib/rules/console-prefix-requires-log-module.mjs";
import { RuleTester } from "eslint";

const ruleTester = new RuleTester();

const prefixWithoutLogModule = [{ messageId: "prefixWithoutLogModule" }];

ruleTester.run("console-prefix-requires-log-module", rule, {
  valid: [
    'console.createInstance({ logModule: "Foo" });',
    'console.createInstance({ logModule: "Foo", prefix: "Foo bar" });',
    'console.createInstance({ logModule: "Foo", prefix: name });',
    "console.createInstance({ logModule: name, prefix: name });",
    'console.createInstance({ "logModule": "Foo", prefix: name });',
    'lazy.console.createInstance({ logModule: "Foo", prefix: name });',
    "console.createInstance({ ...options, prefix: name });",
    "console.createInstance({ [key]: name, prefix: name });",
    "console.createInstance({ maxLogLevel: 'Warn' });",
    "console.createInstance();",
    "console.createInstance(options);",
    "logger.createInstance({ prefix: name });",
  ],
  invalid: [
    {
      code: 'console.createInstance({ prefix: "Foo" });',
      errors: prefixWithoutLogModule,
    },
    {
      code: 'console.createInstance({ "prefix": "Foo", maxLogLevel: "Warn" });',
      errors: prefixWithoutLogModule,
    },
    {
      code: "console.createInstance({ prefix: name });",
      errors: prefixWithoutLogModule,
    },
    {
      code: "console.createInstance({ prefix });",
      errors: prefixWithoutLogModule,
    },
    {
      code: 'globalThis.console.createInstance({ prefix: "Foo bar" });',
      errors: prefixWithoutLogModule,
    },
  ],
});
