# Don't widen to make it pass

- **Widening a callback's return type is widening too.** A callback parameter's
  return type is what the caller relies on: `void` in place of `Promise<T>` lets
  the caller's `await` wait for nothing, and `any` or `unknown` in place of `T`
  unchecks every use of the result. Make the callbacks return what the type
  says and keep the type.
- **Deleting an annotation widens too.** With `noImplicitAny` off, an
  unannotated parameter is `any`, so dropping `@param {Event} e` from a
  `handleEvent` makes every cast inside it unnecessary and every read through
  `e` unchecked. A reviewer remarking that a cast "maybe isn't needed" is asking
  for readability, not for the annotation that made the cast necessary. Answer
  by hoisting the cast into a local, as *Casts, escape hatches and narrowing*
  describes.
- **A widening annotation is not a fix, and `@type {object}` is the worst of
  them.** JSDoc `object` / `Object` resolves to `any` while `noImplicitAny` is
  off, so a `/** @type {object} */` on the variable an error points at silences
  every read through it; `result.anythingAtAll.deeper()` then checks clean.
  Delete the annotation and read what tsc infers: an evolving `let x;` in a JS
  file already resolves to the union of what gets assigned, and the error it
  re-exposes is usually the real finding a line or two away. Most often, a
  caller **extends a returned shape by assignment**. A function returns an
  object literal, a caller does `result.extra = v`, and the inferred shape
  rejects it (TS2339). Either build the whole shape in one expression, `return {
  ...result, extra };`, and both functions type with no annotation; or name the
  full shape in a typedef with the late property optional and annotate the
  local before the first write, `/** @type {SearchData} */ let result = {
  query };`, then assign `result.engine = engine` as before. The annotation
  keeps the object and every later write checked against the typedef, and the
  function's `@returns {SearchData}` says what callers get. *Reading* an
  undeclared property off an object-literal type is allowed (tsc gives an object
  literal's type an implicit index signature for reads); *writing* one is an
  error.
- **That one-expression fix is behavior-neutral only when the object is the
  function's own.** `{...x, extra}` returns a new object where the assignment
  mutated an existing one, so a function that was extending an argument stops
  writing through to whatever its caller still holds. A literal built one line
  up is safe, a parameter is not. Where callers keep the argument in a
  longer-lived structure, add a test pinning the new contract, and say in the
  commit message that the patch is not behavior-neutral. The typedef
  annotation mutates the same object as before, so it has no such caveat.
- **`@typedef {Base} Name` with extra `@property` tags does not extend `Base`.**
  TypeScript reads it as a plain alias and drops the tags silently, so every
  access of an added property is reported against the *base* type. Write the
  intersection (`@typedef {Base & AdditionalX} Name`, with a second typedef
  holding the extra properties), which keeps a documented `@property` for each.
  A non-`@property` block tag among the `@property` lines (e.g. an indented
  `@see`) has the same symptom: tsc drops every tag after it. Fix both problems
  at the source, because each one drops documented properties for every reader,
  not just for tsc.
- **Cast and annotate to the most specific type the value can be, not the first
  one that compiles.** A wider type passes the same check and leaves the members
  the branch reads unchecked or reported at the next site: `Node` for an event's
  `currentTarget` when every listener is registered on an element, `Window` for
  a browser window when the handler reads its `gBrowser`, `Element` for a
  `<browser>`, `BrowsingContext` for a parent-process context that reads
  `sessionHistory`. Name what the registration site or the notifier hands over:
  `Element` (or the element's own class) for a target, `ChromeWindow` from
  `lib.gecko.tweaks.d.ts` for a browser window, `CanonicalBrowsingContext` in
  the parent, `MozBrowser` for `<browser>`, the element's own class (e.g.
  `MozExampleItem`) from the declarations of the component that defines it.
  Expect a reviewer to ask "could this be `Element`?" about anything wider. A
  value the code only compares by identity or uses as a `WeakMap` key has no
  members to name: type it `WeakKey`, a real `object | symbol` that rejects
  primitives and property access, not JSDoc `object`. Where the value goes
  into a collection keyed by a narrower type, such as `WeakSet<Element>`, use
  that type instead, since `symbol` is not assignable to it. `{}` rejects
  property access too but accepts primitives.
- **A `@template` that only passes its argument's type through to the return
  adds nothing unless a checked caller reads the narrower return type.** It
  makes every reader track a type parameter, so replace it with the constraint
  type and count the tsc errors again. Two shapes recur. A template over two
  record types that differ only in which keys are optional (`Omit` plus
  `Partial<Pick>`) does nothing under `strictNullChecks: false`, where the two
  are the same type. An `appendChild` or `insertBefore` override needs no
  template to match its base either: Gecko's `Node` declares `appendChild(node:
  Node): Node`, not lib.dom's generic. Keep a template only where the
  measurement shows a caller relying on it.
- **Annotate a bare container: it leaves every read unchecked, and the
  annotation usually adds no errors.** `new Map()` and `[]` infer `Map<any,
  any>` and `any[]`, so every read through them is unchecked and a use site that
  would otherwise error goes quiet. Annotate the field rather than casting at
  the use site an error points at: the type is written once, at the declaration,
  and the reads need no cast. Count the errors afterwards. The count can drop,
  since the assignment the use-site cast was fixing type-checks once the
  container says what it holds, and it can rise where a stored value's own type
  is narrower. Annotate a container only when its element type is real. If a
  collection's API takes a deliberately loose `{object}` (e.g. a listener list,
  where implementing only a few of the methods is normal), it types as
  `object[]` and the annotation checks nothing.
