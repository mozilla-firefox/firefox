# Classes, receivers and `this`

- **A base class calling hooks that only its subclasses define declares them
  `@abstract`.** `this.hook()` in the base raises `TS2339` on every call. In the
  base, declare each hook once as a method that throws, with `@abstract` and
  typed `_`-prefixed parameters in its JSDoc. tsc then checks each subclass
  override against it.
- **Give `@this {T}` to a method that runs with a receiver other than the
  surrounding class, or to a function that raises TS2683.** A callback assigned
  to a field and invoked by someone else raises `TS2339 … does not exist on type
  <TheClass>` on every read through `this`, and the annotation is the whole fix.
  A standalone function that reads `this` raises `TS2683 'this' implicitly has
  type 'any'` instead where `noImplicitThis` is on, and takes the same fix.
  Adding any JSDoc block to a `function (...args)` makes `jsdoc/require-param`
  demand the rest parameter be documented too, so the block needs `@param
  {...any} args` beside the `@this`.
- **Import a system module rather than reaching it through an object that holds
  it.** A `.sys.mjs` has one instance per process, so `win.SessionStore`,
  `browser.ownerGlobal.PrivateBrowsingUtils` or `doc.defaultView.CustomizableUI`
  is the same object a `declareLazy` entry gives you: the import is
  behavior-neutral and typed, while the read through the holder is typed only if
  the holder's type declares it, and is usually `any`. A service getter that
  `browser.js` defines on the window with `XPCOMUtils.defineLazyServiceGetters`
  (e.g. `BrowserHandler`) is the same case: give the module its own
  `declareLazy` service entry, `BrowserHandler: { service:
  "@mozilla.org/browser/clh;1", iid: Ci.nsIBrowserHandler }`, rather than a
  declaration in `browser-window.d.ts`. This does not apply to
  per-window values (e.g. `gBrowser`, a window script's globals, a per-window
  `.mjs`); read those off the window, typed as `BrowserWindow`. The import also
  makes tsc check the call's arguments, which it never did through the holder. A
  window taken from `documentGlobal` or `ownerGlobal` is a `WindowProxy`, and a
  `BrowserWindow` parameter rejects it: `isChromeWindow` is `boolean` on
  `WindowProxy` but `true` on `ChromeWindow`. Cast it once where the module gets
  it, `/** @type {BrowserWindow} */ (this.documentGlobal)`.
- **After a scripted rewrite into private fields, check every receiver: tsc does
  not.** A `this.#field` inside a method of an object literal, such as an
  iterable stored in a class field (`#exampleItemWindows = {
  *[Symbol.iterator]() { … } }`), type-checks clean and throws `can't access
  private field or method: object is not the right class` at runtime, because
  `this` there is the literal. For example, a `window.__exampleId` read
  rewritten to `this.#windowIds.get(window)` inside such an iterator throws on
  the first iteration. To list each `this.#…` where the nearest non-arrow
  function is not a class method and sits outside any field initializer or
  static block, run this from the checkout:

  ```
  ./mach node .claude/skills/typescript-fix-errors/scripts/check-private-this.mjs FILE…
  ```

  It needs the top-level `node_modules`; install it with `./mach eslint
  --setup`. A hit runs fine when its function is always called on an instance,
  e.g. installed on the class's prototype or bound to an instance, so read each
  one. Reach the instance from any other site through the module's exported
  singleton or a captured reference.
- **A member that code looks up by a computed name (e.g. `this[name]`, or a
  dispatch table keyed by strings) cannot be `#private`.** A `handleEvent` that
  calls `this["on_" + event.type]` needs its `on_*` handlers public. A JSDoc
  `@private` tag makes tsc treat the member as private: a call from outside the
  class fails with TS2341 (`is private and only accessible within class`), and
  the class's own `this[name]` lookup still type-checks. sphinx-js also leaves
  `@private` members off a generated API page.

- **A module that registers itself as an `nsIObserver` cannot be a static
  class.** `nsIObserver` is a `[function]` interface, so XPConnect treats a
  function it is handed as the `observe` callback itself, and a class passed as
  `this` from a static method gets called without `new` and throws. Keep an
  exported instance for such a module. A module without observers can export a
  static class. Reach its static private members through the class name, not
  `this`, since a subclass receiver breaks `this.#field`.
