# Option bags

- **Only a *destructured* option bag raises anything.** A plain `aOptions = {}`
  parameter in a JS file is an evolving any, so `aOptions.foo` checks against
  nothing; `{ foo } = {}` produces `Property 'foo' does not exist on type '{}'`.
  A destructuring default types that one property, so such a bag reads `{
  exampleFlag?: boolean; ... }` rather than `{}`, and `grep "on type '{}'"`
  finds most of a run's bag errors but not all. To make tsc check a bag, rewrite
  it as a destructuring.
- **A bag that also accepts a window cannot keep its nested `@param` rows.**
  `TS8032` ("Qualified name … is not allowed without a leading '@param {object}
  …'") means the parent tag is not typed exactly `object`. A `{Window|object}`
  parent raises it on every row under it. The rows are not just undocumented:
  tsc types the whole parameter as `any`. Move the rows into a `@typedef
  {object}` and give the parameter `{Window|ThatTypedef}`, or a second
  `@typedef` naming that union when several methods take it. `x instanceof
  Ci.nsIDOMWindow` does not narrow it, because the interface is empty. The else
  branch keeps `Window`, so reads of the bag's keys there pass only through the
  `Window` index signature and check nothing. Cast once to the bag's typedef and
  read through that (`let options = /** @type {ThatTypedef} */ (aSource);`). If
  `docs_source.py` (under *JSDoc has a second and third audience*) names a page
  for the file, the typedef's `@property` rows appear nowhere on it, because
  `js:autoclass` renders members only; name the keys in the parameter's
  description when a reader needs them (the section "Members that render
  wrongly or not at all" of the `documentation` skill's
  `references/js-api-references.md`).
- **A required property in a bag that defaults to `{}` errors at the default,
  not at the callers.** The one TS2741 points at `= {}`, and marking the
  property optional with JSDoc's `[name]` syntax makes the annotation contradict
  itself: an optional type beside a description saying the method throws without
  it. Check whether any caller omits the bag (a test helper often fills the
  property in, and the runtime usually already throws), and if none does, drop
  the default. The annotation then says what the code enforces, `@throws`
  documents the guard, and a caller that passes a bag without the property
  becomes an error as soon as its own file comes under the checker.
- **A bag forwarded to another method raises TS2559, and the fix is deciding
  which bag the parameter is.** A method that documents a flag or two of its own
  and passes the whole bag on gets `TS2559: Type '{ exampleOwnFlag?: boolean; …
  }' has no properties in common with type '{ exampleCalleeFlag?: boolean; … }'`
  at the forwarding site: the parameter is really two bags at once. (Document
  nothing and the error goes away along with the coverage.) The parameter can
  have one of three shapes, and the error does not say which one you have. Where
  the method reads its own flags and the remainder belongs to the callee, take
  them out in the signature and forward `...rest`: it types as `{}`, satisfies a
  callee that takes only optional properties, and stops the callee receiving
  flags it ignores. Where it reads nothing and hands the bag straight on,
  document the parameter as the callee's shape. Where several methods share one
  vocabulary, name it in `types/*.ts` and use it on *both* sides, since a copy
  on the caller drifts. Only that last one checks the callers, and where
  `docs_source.py` names a page for the file it re-renders that page (param rows
  become a typedef entry), so file it as its own bug rather than adding it to
  the current patch.
- **A method that forwards to another class's method takes its types from that
  method.** A stand-in for a class across a process boundary, such as an
  `ExampleItemControllerProxy`, declares `@param
  {Parameters<ExampleItemController["load"]>[0]}` and `@returns
  {Promise<ReturnType<ExampleItemController["load"]>>}`, so a change to the
  original's signature shows up as an error at the proxy instead of a copy that
  drifts. Wrap in `Promise` only when the original is synchronous; an `async`
  original's return type is already a promise.
- **Never derive a type from a module's own object inside that module.** A
  `@param {Parameters<ExampleLinkHelper["openExampleLinkIn"]>[3]}` in
  `ExampleLinkHelper.sys.mjs`, or a module-level `@typedef` built from `typeof
  ExampleLinkHelper.openExampleLinkIn`, is circular. With `noImplicitAny` off,
  as in most projects, tsc then types the whole `ExampleLinkHelper` object as
  `any` without an error. No importer's call into it is checked any more. A file
  outside every `checkJs` project reports nothing at all. Derive the type from
  another file: the proxy above is safe because `ExampleItemController` lives in
  a different module, and a declaration in a `.d.ts` file can import the
  module's type:

  ```ts
  params?: Parameters<typeof import("resource:///modules/ExampleLinkHelper.sys.mjs").ExampleLinkHelper.openExampleLinkIn>[3];
  ```

  Confirm the object is still typed with the `@type {number}` probe at the top
  of this skill.
