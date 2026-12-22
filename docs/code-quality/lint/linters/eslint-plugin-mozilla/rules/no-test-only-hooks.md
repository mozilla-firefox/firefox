# no-test-only-hooks

Rejects names that mark a test-only hook, such as `_setClientForTesting`,
`runNowForTesting` or `testOnlyFlush`, in production code. A hook lets tests
skip the code paths that break in practice, and it invites more hooks. Instead,
stub the objects production code calls with sinon, make tunable numbers prefs,
or test through public code paths.

The rule matches `testOnly` and `forTest` at the start of a name and `TestOnly`
and `ForTest` on a camel-case boundary, so words such as `latestOnly` and
`beforeTest` are allowed. It reports every use of such a name, including calls.

## Examples of incorrect code for this rule

```js
export function _setRemoteClientForTesting(client) {
  gClient = client;
}

const Scheduler = {
  async runNowForTesting() {},
};
```

## Examples of correct code for this rule

```js
// In a test: stub the object production code calls.
sinon.stub(RemoteSettings("collection"), "get").resolves(records);
```
