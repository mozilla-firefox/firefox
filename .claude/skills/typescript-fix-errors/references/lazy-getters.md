# Lazy getters and runtime-defined properties

- **Whether `lazy` is typed depends on which helper built it (convert the file
  to `declareLazy` before you count its errors).** See *Read the number* in
  `typescript-rollout`. A bare object plus
  `ChromeUtils.defineESModuleGetters(lazy, ...)` is an evolving any (a value
  with no declared type, which tsc treats as `any`), so tsc checks nothing read
  through it. The helper is declared `(aTarget: any, aModules: any)`, and
  nothing maps a URL to a module type. With `noImplicitAny: false`, even
  `lazy.NoSuchModule.atAll()` type-checks without an error. Moving something
  onto that `lazy` *removes* errors without checking anything, and `instanceof
  lazy.Something` is not understood either. `XPCOMUtils.declareLazy` returns `T
  & DeclaredLazy<L>`, which resolves each entry: a module URL through the
  generated `Modules` map, `{pref}` to the general type of its default (e.g.
  `boolean` rather than `true`), `{service}` to the QI result, `() => value` to
  the value.
- **Convert every lazy getter in a file at once; a partial conversion raises new
  errors.** A file often has `ChromeUtils.defineLazyGetter`,
  `XPCOMUtils.defineLazyPreferenceGetter` or `defineLazyServiceGetter` calls
  alongside the module-getter block. `declareLazy` returns a new object, so any
  of those left as separate statements operating on it are absent from
  `DeclaredLazy<L>` and every use raises `TS2339`. Fold them in as `() =>
  value`, `{pref}` and `{service}` entries.
- **A lazily imported module is a value, not a type namespace.** `@type
  {ExampleStore.Item}` with `ExampleStore` coming off `lazy` fails with `Cannot
  find namespace 'ExampleStore'`. Type the value from the instance the code
  actually holds, through an alias in the project's `types/*.ts`: `type
  ExampleLogger = typeof import("../ExampleStore.sys.mjs").exampleLogger;`.
- **TS2322 on an assignment to an existing `let` is usually the promise-chain
  idiom**: `let p = a.then(f); p = p.then(g)`, where `g` returns something else
  so the second assignment conflicts with the type inferred from the first. It
  appears only once the right-hand side is typed at all, so it arrives with a
  `declareLazy` conversion. Give the first value its own name. Don't widen it
  with `@type {Promise<any>}`. Don't restructure it into one chained expression
  either: that reindents the whole block, and the reviewer must read the diff as
  a rewrite. A parameter reassigned to a different shape is the same error, e.g.
  a `setExampleMode(mode)` that reuses `mode` for the input bag and for the
  stored mode it builds. Give the built value its own name and each shape its
  own typedef. Where a setter fills in defaults, the input type can derive from
  the stored one, `@typedef {Partial<Omit<ExampleMode, "isExampleDerived">>}
  ExampleModeInput`, so the two cannot drift.
- **A property defined on `this` at runtime does not exist for tsc, whichever
  helper defines it.** Declare the thing on a `declareLazy` object, then choose
  how the outside reaches it. An explicit `get X() { return lazy.X; }` keeps the
  public name and is checked, and it is the only option when a caller cannot
  import the class (e.g. a receiverless capture, a window subscript). It adds
  one public member per entry, which a reviewer reads as API growth, so where
  consumers can import, a `static prefs = XPCOMUtils.declareLazy({…})` holding
  all of them costs one member; consumers read `Class.prefs.X` through the
  lazy-import block they usually already have. Keep the module's internal
  entries on the module `lazy`, put on the static only the entries that code
  outside the module reads, and add a comment at the declaration that says so.
- **A smart getter that replaces itself fails, because tsc types a getter-only
  member as read-only.** `get panel() { delete this.panel; this.panel = …;
  return this.panel; }` on an object literal raises TS2704 on the `delete` and
  TS2540 on the assignment. Define the value instead: `let panel = …;
  Object.defineProperty(this, "panel", { value: panel }); return panel;`.
  Redefining the configurable accessor as a data property keeps it enumerable
  and configurable, as `delete` plus assignment did. Only `writable` becomes
  false, so first check that nothing assigns to the property. Prefer this to
  caching the value in a module-level variable behind the getter.
- **Declare an expando (a property that code adds to an object at runtime) that
  another module sets with a JSDoc-only line in the constructor**: `/** @type
  {MozExampleItem} */ this.exampleChild;`. tsc reads the typed expression
  statement as a declaration. It rejects an assignment of the wrong type
  elsewhere, and it still flags undeclared names. At runtime, the line only
  reads a property that is not there yet. Even a bare class field defines an own
  `undefined` property on every instance: it shows up in `in` checks,
  `Object.keys` and devtools, and on a custom element it overwrites a value set
  before the element upgraded. `= null` is worse again, since it changes what
  every consumer reads before the first write. Keep a field for a member the
  class itself should initialize. Custom elements in the tree already declare
  a property their owner sets this way. A directory with an `.eslintrc.mjs` that
  turns on `no-unused-expressions` rejects the line;
  there, use a class field, or an `// eslint-disable-next-line
  no-unused-expressions` comment where the field's own `undefined` would break
  something.
- **An expando a module sets on DOM elements it creates takes a named
  intersection typedef.** No class owns those elements, so the constructor line
  above has nowhere to go. Name the shape once, `@typedef {HTMLElement & {
  exampleIndex?: number }} ExampleSelectable`, and use the name on the field
  that stores one, on the `@returns` of every getter that hands one out and on
  the `@param` of every helper that takes one. Values passed between methods
  then need no annotation, and you cast only at the DOM reads that return a
  bare `Element`: `firstElementChild`, `closest()`, `querySelectorAll()`. Type a
  parent's children the same way (`HTMLElement & { children:
  HTMLCollectionOf<ExampleRow> }`) and reading them needs no cast.
- **Moving an expando into a `data-*` attribute is not a typing fix.**
  `element.dataset.x` type-checks with no declaration, but it writes an
  attribute: the value shows in the DOM, matches attribute selectors, serializes
  with the element and fires mutation observers. Keep the expando and type it
  with the typedef above, or, where the value is private state of one module,
  hold it in a `WeakMap` keyed by element.
- **Before declaring a flag that one module sets on an element for another to
  read, check whether it needs to live on the element at all.** State that
  one module sets on an element just before it dispatches an event, for that
  event's listener to read, can travel with that event instead, in its
  `detail` when the module dispatches a `CustomEvent`. Otherwise the state can
  live somewhere the module owns, depending on the case (e.g. a `WeakMap` or a
  helper object), and then it needs no declaration on the element type.
- **A `declareLazy` entry that comes out `never` is a mapping failure, not a
  defect in the code that reads it.** `DeclaredLazy` looks the module URL up in
  `lib.gecko.modules.d.ts` and keys that module's exports by the *property
  name*, so an unlisted module or a key that is not an export name yields
  `never`, and every use raises `TS2339 ... does not exist on type 'never'`
  (`Helper: ".../ExampleHelper.sys.mjs"` is `never`; `ExampleHelper:` is the
  module's real type). `tools/ts/build_paths.js` generates that file and
  `tspaths.json` by scanning the tree for import forms and module URIs in string
  literals. Only a URI passed to `importESModule`, `defineESModuleGetters`,
  `declareLazy` or `defineLazy` goes into `lib.gecko.modules.d.ts`, so a module
  that is only ever named in a static `import` is missing. Adding the first such
  call does not update the checked-in copy: regenerate with `./mach ts update`,
  and commit only your entries (*Land the project passing, then register it with
  the linter* in `typescript-rollout`). If the entry is still `never` after the
  regeneration, the key is not one of the module's export names. Further
  reading: `docs/code-quality/typescript/index.md`, section "Updating
  Gecko Type Definitions". Even when the entry resolves, tsc does not catch a
  misspelled member name. A module's export object is a JS object literal, and
  tsc lets you read any property name off one (it has an implicit index
  signature). Arity and nested typed members are still checked.
- **A window expando is unchecked `any`, and declaring it does not change
  that.** The generated `Window` has the string index signature `[name: string]:
  any`, which accepts any property name. It comes from `Window.webidl`'s
  `LegacyUnenumerableNamedProperties` (named access to frames and `id`'d
  elements), so `win.__exampleId`, `win.gBrowser` and `win.gBrwoser` all pass. A
  declared member types the correct spelling but the misspelling still falls
  through to the signature. Where one module owns the value, keep it in a
  private `WeakMap` keyed by window and give other code an accessor. To read
  browser-window globals off a window value, type it as `BrowserWindow`, and add
  a global it lacks to the namespace: *Declare cross-module types* in
  `typescript-rollout` gives the two files and the lines each takes. A project
  including `tools/@types/browser-window.d.ts` sees the globals in its system
  modules too, where they do not exist at runtime; tsc passes a bare `gBrowser`
  there and only ESLint's `no-undef` rejects it. System modules are not
  namespace members; see **Import a system module rather than reaching it
  through an object that holds it** in `classes-and-this.md`. Removing a member
  raises no error at a reader, so grep for the reads first. `arguments` cannot
  be declared as a global binding and stays unchecked. If you drop the index
  signature tree-wide, most of the new errors in the projects the CI lint job
  checks come from these globals.
