# Casts, escape hatches and narrowing

- **Hoist a cast-of-a-cast out of a condition into a destructured local.**
  `contains(/** @type {Element} */ (/** @type {MouseEvent} */
  (e).relatedTarget))` is hard to read; a local with one cast per step keeps
  both checks: `let { relatedTarget } = /**
  @type {MouseEvent} */ (e);` above the `if`, then `contains(/** @type {Element}
  */ (relatedTarget))`. Inside a `case`, the `let` needs a braced block
  (`no-case-declarations`).
- **A `/** @type {T} */` on a `return` statement checks nothing.** tsc reads
  `@type` on a declaration or as a parenthesized cast and ignores it on a
  statement, so a wrong or extra property in the returned literal passes. Put
  `@returns {T}` on the function, or write `return /** @satisfies {T} */ ({ …
  });` where the return type should stay inferred. An override of a typed base
  method, or a function inside a contextually typed object, already gets a wrong
  property type reported, but not an extra key: tsc checks an inferred return
  type for assignability only, so only `@returns` or `@satisfies` rejects an
  extra key. Delete the `@type` there, and add one of the two where an extra key
  would be a bug.
- **Type a listener or callback object you hand to an API by that API's
  parameter type, not with a `@param` on each method.** `/** @type
  {Parameters<typeof api.addThing>[0]} */` on a listener object lets tsc infer
  each callback's parameters and reject a method name the API does not know
  (TS2353). A `@param` on each method checks the method's body but not its name,
  and the object passes the API call unchecked. So the change pays off even
  where every method's `@param` is already right. Probe the parameter type first
  with the `@type {number}` check at the top of this skill: where the API takes
  `any`, the `Parameters<>` type is `any` too and checks nothing.
- **An explicit `@type {any}` is a hole to justify, not a fix, and it belongs in
  `types/*.ts`, named.** Delete it and read what tsc says before keeping it:
  most of the ones a rollout writes hide a problem in the code (the forwarded
  bag under *Option bags*, a `{}` default that made a required property error).
  What survives is usually a *declaration* someone else owns: a class another
  component keeps private, a typedef a sibling module names but never defines.
  Put those in `types/*.ts` as a named alias with a `TODO(bug NNNNNN)` above it,
  not inline at the use site. A named alias gives you one place to change when
  the real type lands, you can grep for it until then, and the bug names the
  owner.
- **A cast TS rejects outright (TS2352) is a missing overload as often as a bad
  cast.** Gecko's generated `Document` lacks lib.dom's namespaced
  `createElementNS` overloads, so an element in another namespace comes back as
  `Element`, and code that casts it to a namespaced type casts twice, through
  `unknown`. `tools/@types/lib.gecko.tweaks.d.ts` declares the SVG overload,
  returning `SVGElement`; follow that pattern beside it for another namespace,
  at the price of a tree-wide typings edit and a second reviewer group. Return
  the base type, not a tag-name map: the generated `SVGElementTagNameMap` and
  `MathMLElementTagNameMap` are **empty**, unlike the hand-written
  `XULElementTagNameMap` beside it, so keying on the qualified name resolves
  nothing. Comment the declaration with what it maps, not with the assignability
  error that prompted it; that belongs in the commit message.
- **Cast an `Element` to a union of element types, not to a mixin interface.**
  `Element` and a mixin such as `HTMLOrSVGOrMathMLElement` each have members the
  other lacks, so tsc rejects a cast between them with TS2352. `/** @type
  {HTMLElement | XULElement} */` passes and keeps the mixin's members, e.g.
  `focus()`.
- **`createXULElement` types its result by tag alone, so an element created with
  `is:` needs a cast.** `createXULElement("example-row", { is:
  "example-special-row" })` comes back as whatever `XULElementTagNameMap` maps
  the tag to, or `XULElement`; cast it to the `is:` class. Don't add the tag to
  the map: the map is global and keyed by tag, while the class depends on `is:`.
- **For an HTML element, `document.createElement(tag)` is already typed by tag
  name; use it before writing a `createElementNS` wrapper.** Gecko's `Document`
  declares `createElement<K extends keyof HTMLElementTagNameMap>`, so
  `createElement("canvas")` returns an `HTMLCanvasElement`, while
  `createElementNS(XHTML_NS, tag)` returns a bare `Element`. In an HTML document
  and in an `application/xhtml+xml` one such as a chrome window's `.xhtml`,
  `createElement` creates the element in the XHTML namespace, so the switch is
  behavior-neutral there; in any other XML document it creates a null-namespace
  element, and that is the case an explicit namespace is for. A helper that
  wraps `createElementNS` in a `@template` over the tag map and an `any` cast
  reimplements the overload.
- **`|undefined` is a no-op with `strictNullChecks` off, so it documents rather
  than checks.** Most project tsconfigs set `strictNullChecks: false`, which
  makes `T|undefined` and `T` the same type. Dropping the member from an
  annotation changes no error, and adding it back costs none. A cast written
  without it reads as a claim that the value is always there, and a correct `?.`
  downstream then looks defensive. For example, `Array.prototype.at()` returns
  `T|undefined`, and an index clamped with `Math.min(index, items.length)` is
  inclusive of the end, so the append case legitimately yields nothing. A bounds
  check just above the line is not evidence either; read what the clamp permits.
  Keep the member where the value really can be absent: it is the only thing
  telling a reader why the optional chain that follows is there.
- **A JSDoc type predicate is the alternative to a cast at every narrowing
  site.** TypeScript honours `@returns {element is MozExampleItem}` on the
  component's own `isExampleItem`-style helpers, and eslint accepts it, so every
  `if (this.isExampleItem(x))` the code already runs starts narrowing, and
  `accept-typescript-types.mjs` passes it through to a rendered page with its
  `@returns` prose. The tree's tsc infers a predicate through an arrow wrapper,
  so `el => ExampleManager.isExampleItem(el)` still narrows. A predicate reached
  through an `any` receiver, such as an undeclared window global (`el =>
  gExampleManager.isExampleItem(el)`) or a `lazy` entry from
  `defineESModuleGetters`, returns `any` and does not narrow. Reach the helper
  through a typed binding, such as a destructured static (`const { isExampleItem
  } = ExampleManager`). A predicate result held in a variable narrows only
  through a `const`: `const isMouse = isInstance(event, MouseEvent); if (isMouse
  && event.button == 2)` narrows `event`, and the `let` version does not. A
  realm-safe `instanceof` helper types as `@template T`, `@param {{ new
  (...args: any[]): T }} iface` and `@returns {value is T}`.
- **Declare a member that a type never has as `undefined`.** Code that reads
  `x.exampleFlag` off an item-or-group union and relies on a group's being
  `undefined` does not need a guard at each site: `exampleFlag?: undefined` on
  the group states the contract once. It silences a deliberate misread too, so
  it fits where the falsiness *is* the contract, not where a real narrowing is
  missing. Before pointing the alias at a real class, give the class the member:
  a getter that returns the constant, with `@returns {false}` or `@returns
  {null}`, so the alias needs no overlay. Take the constant from the type the
  union's other members declare for it (`false` for a boolean, `null` for an
  object or `null`), not `undefined`, which only restates the absence. Don't use
  a JSDoc-only `/** @type {undefined} */ this.exampleFlag;` line either: it
  declares a member the element does not have at runtime. A getter turns an
  absent member into a value, so first check every read of it for code that
  tells the two apart (e.g. `=== undefined`, `in`, `hasOwnProperty`, `??`, or
  serialization that would now write the key). The class can belong to toolkit
  or another team; weigh how far the change spreads against the checking it
  buys. Where a read tells them apart or the change would outgrow the patch,
  intersect the alias instead (`import("…").ExampleGroup & { exampleFlag?:
  undefined }`), a declaration nothing checks against the class.
