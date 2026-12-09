# console-prefix-requires-log-module

Disallows a `console.createInstance` call with a `prefix` and no
`logModule`. Using the `prefix` as the `MOZ_LOG` module name is deprecated,
and will be removed in [bug 2095093](https://bugzilla.mozilla.org/show_bug.cgi?id=2095093).

## Examples of incorrect code for this rule

```js
console.createInstance({ prefix: "LoginStorage" });
console.createInstance({ prefix: `Connection ${identifier}` });
```

## Examples of correct code for this rule

```js
console.createInstance({ logModule: "LoginStorage" });
console.createInstance({ logModule: "Sqlite", prefix: `Connection ${identifier}` });
console.createInstance({ logModule: "console", prefix: "LoginStorage" });
```
