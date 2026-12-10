# XPCOM and XPIDL types

- **An XPCOM instance used through more than one interface needs a named
  intersection.** `Cc[cid].createInstance` is generic (`createInstance<T>(aID:
  T): nsQIResult<T>`, as are `getService`, `QueryInterface` and
  `Components.Constructor`), so an instance used through the IID it was created
  with needs no cast. Each is keyed on a single IID, so a component with no
  interface of its own cannot be inferred, e.g. an `nsExampleFilter` that
  implements `nsIWebProgress` and `nsIWebProgressListener2`, handed to code
  expecting each. Name the pair in `types/*.ts` and cast to that name at the
  creation sites, so the intersection is written once and the field that stores
  it can hold it.
- **A typed DOM element handed to an `nsISupports` parameter needs a cast
  back.** The DOM element typings declare no `QueryInterface`, and `nsISupports`
  is a weak type (every member optional), so
  `Services.obs.notifyObservers(element, topic)` with `element` typed as its
  element class fails the weak-type check once the handler that used to pass an
  untyped `EventTarget` narrows it. Write `/** @type {nsISupports} */ (element)`
  at the call; the element is an XPCOM object at runtime and the cast states
  that.
- **An XPIDL enum is reachable only through its interface's namespace.** The
  generated `declare enum nsILoadInfo_SchemelessInputType` sits outside the
  `declare global` block of `lib.gecko.xpcom.d.ts`, so the flat name raises
  TS2304. The generator also emits `namespace nsILoadInfo { type
  SchemelessInputType = ... }` inside the global block, and tsc and eslint's
  jsdoc rules both accept `{nsILoadInfo.SchemelessInputType}` in an annotation.
  An indexed-access alias (`type X = nsILoadInfo["schemelessInput"]` in
  `types/*.ts`, or inline as `{nsILoadInfo["schemelessInput"]}`) is the fallback
  for an enum with no namespaced alias.
- **A JS object implementing an XPCOM interface must declare every member, and
  matching XPConnect's own conversions is behavior-neutral.** A tree view
  assigned to `tree.view` raises TS2739 for each `nsITreeView` method it omits,
  and TS2322 where a method returns something other than the declared type.
  XPConnect has always converted the return value (`getCellValue` returning a
  boolean or 0 reached the tree as `"true"`, `"false"` or `"0"`), so writing the
  conversion out changes nothing, e.g. `String(…)` for an `AString`. Stubs for
  methods the caller cannot reach change nothing either (e.g. `drop` on a tree
  that refuses drops, `setCellText` on one that is not editable). This is the
  converse of **A runtime conversion added to satisfy a parameter's type is a
  behavior change**: there the conversion is new, here it already happened. Say
  in the commit message whether the conversion is new or already happened.
