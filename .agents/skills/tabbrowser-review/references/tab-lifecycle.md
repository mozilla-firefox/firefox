# Tab lifecycle

Code paths are relative to `browser/components/tabbrowser/`. Background:
`docs/opening-tabs.md`, `docs/tabs-opened-by-content.md`,
`docs/lazy-browsers.md` and `docs/moving-tabs-between-windows.md`.

## Opening tabs and loading URLs

- **A URL that came from web content or the user must be opened with
  `openWebLinkIn` or `gBrowser.addWebTab`, never `openTrustedLinkIn` or
  `addTrustedTab`.** The trusted variants load a `javascript:` or `data:` URL
  from a page with the system principal as the triggering principal, bypassing
  the checks a page's principal would get, in every window kind.
  `addTrustedTab` also replaces a passed `triggeringPrincipal` with the system
  principal, where `openTrustedLinkIn` keeps it. See `docs/opening-tabs.md`
  "Which function to call" and `Tabbrowser.addTrustedTab`.
- **New chrome code must open tabs through `openLinkIn` and its wrappers, and
  call `gBrowser.addTab` only when it needs what only `addTab` offers (a lazy
  browser, `skipLoad`, `insertTab: false`, `preferredRemoteType`).** `addTab`
  ignores `browser.tabs.loadInBackground` and appends at the end of the tab
  strip unless it has an opener or `relatedToCurrent`. It takes a container
  only from an opener or `relatedToCurrent`, so a bare `addTab` from a
  container tab opens in the default container unless it passes
  `userContextId`. See `docs/opening-tabs.md` "When gBrowser.addTab is right".
- **A tab meant to be in front must be opened with `inBackground: false`, not
  selected after `addTab` returns.** Without an opener, only a foreground open
  sets `owner`, so closing a tab selected afterwards goes to its neighbour
  instead of back to where the user was. See `Tabbrowser.addTab`.
- **A load into `"current"` that runs after an `await` or an actor message must
  pass `targetBrowser`.** Otherwise it lands in whichever tab is selected by
  then. See `docs/opening-tabs.md` "Where the load lands".
- **A caller must not assume a `"current"` load stays in the current tab.**
  `openLinkIn` moves it to a new foreground tab for the Firefox View tab, a
  different `userContextId`, or a pinned tab changing host, even with
  `inBackground: true`. See the same section and `openLinkIn` in
  `browser/modules/URILoadingHelper.sys.mjs`.
- **Code that opens tabs or windows, or writes saved and closed tab group
  data, must check privateness at the API, not only in the UI that calls it.**
  Opening into another window must pass `private` (new windows only) or
  `forceNonPrivate` when the target's privateness differs from the source's,
  or the load lands in a window with the source's privateness. A second caller
  (an extension API, a keyboard shortcut) otherwise writes private tabs into
  normal-window state: `SessionStore.addSavedTabGroup` refuses a private
  window, and the closed-tab and closed-group paths need the same check. See
  `getTargetWindow` in `browser/modules/URILoadingHelper.sys.mjs`.

## Tabs opened by web content

- **The `nsIBrowserDOMWindow` handlers must take the container and
  privateness from `openWindowInfo.originAttributes` or the opener, never from
  the selected tab.** Otherwise a page can put its popup into another
  container. See `docs/tabs-opened-by-content.md` "How the front end places
  and selects a new tab" and `BrowserDOMWindow` in
  `browser/modules/BrowserDOMWindow.sys.mjs`.
- **The triggering principal and user activation must reach `addTab`
  unchanged from Gecko.** Upgrading either lets a page skip the popup blocker
  or load with a stronger principal. See `Tabbrowser.addTab`
  (`hasValidUserGestureActivation`).

## Lazy browsers

- **Code that may touch a lazy tab's browser must test `tab.linkedPanel`, not
  `tab.linkedBrowser`, and read only the substituted properties (e.g.
  `currentURI`, `contentTitle`, `remoteType`, `audioMuted`) or
  `SessionStore.getLazyTabValue`.** `linkedBrowser` always exists, and
  session-restored and discarded background tabs are lazy. Any other property
  in `#browserBindingProperties` (e.g. `webProgress`, `messageManager`,
  `documentURI`, `characterSet`) inserts the browser, which creates a docShell
  and a content process for a background tab and fires `TabBrowserInserted`.
  This holds for a `TabOpen` handler too, which waits for `TabBrowserInserted`
  when it needs more. See `docs/lazy-browsers.md` "What a lazy tab has" and
  "The substituted properties", and `Tabbrowser.#createLazyBrowser`.
- **Code that loads into or shows a lazy or pending tab must insert its
  browser, not reload it, and wait for `SSTabRestoring` before loading,** as
  `tabs.update` and the lazy `reload` do. Session restore intercepts a reload
  and restores the tab instead, so the reload is wasted. See
  `Tabbrowser.insertBrowser` and `docs/lazy-browsers.md` "The substituted
  properties" and "Making the browser real".

## Discarding and unloading

- **A discard must be preceded by `await gBrowser.prepareDiscardBrowser(tab)`,
  and its caller must handle `discardBrowser` returning false.** Without the
  flush, session store restores stale state. `discardBrowser` refuses a
  selected, closing, lazy or non-remote tab, a closing window, and a tab with a
  `beforeunload` handler or open dialogs unless `forceDiscard`. See
  `docs/lazy-browsers.md` "Discarding a browser" and
  `Tabbrowser.discardBrowser`.
- **Code that keeps a browser, its `browsingContext`, or a map keyed on either
  must drop it on `TabBrowserDiscarded`.** The `<browser>` element survives the
  discard, and touching it later builds a new docShell. See
  `docs/lazy-browsers.md` "Discarding a browser".
- **Tab unloader changes must keep every `NEVER_DISCARD` entry in
  `criteriaTypes`, and the skip for tabs used within
  `browser.tabs.min_inactive_duration_before_unload`.** Otherwise memory
  pressure unloads a tab the user is using. See `criteriaTypes` and
  `getSortedTabs` in `TabUnloader.sys.mjs`, and `docs/tab-unloading.md`.

## Moving tabs between windows

- **A move to another window must go through `adoptTab`, `adoptTabGroup` or
  `adoptSplitView`, and handle refusal: `adoptTab` returns `null`, the others
  throw a TypeError partway through.** The members already adopted stay in the
  target window. A move is refused across privateness, Fission or remoteness,
  and for a closing tab or window. See `docs/moving-tabs-between-windows.md`
  "Which function to call" and "When a move is refused".
- **State a change keeps on a `<tab>` or `<browser>` (e.g. an expando, a
  WeakMap entry, a listener) must be copied in `swapBrowsersAndCloseOther` or
  followed through `EndSwapDocShells`, and an actor must look up
  `embedderElement` each time it needs the browser.** A move closes the source
  tab, so the state stays behind, and a cached browser is the old one.
  Re-registering on `SwapDocShells` instead of `EndSwapDocShells` attaches the
  listener to the browser that is going away. See
  `docs/moving-tabs-between-windows.md` "What a move keeps and what it
  replaces" and "Following a tab's content across a move".
- **Teardown must not rely only on `TabClose` for a tab that may move.** Moving
  the last tab of a window closes that window without a `TabClose`, and a
  `TabClose` with `detail.adoptedBy` is a move, not a close. See
  `docs/moving-tabs-between-windows.md` and `docs/tab-events.md` "The tab
  events".

## Closing

- **A check for "the last tab in the window" must count tabs that are
  `isOpen` and not `hidden`, not tabs that are `visible`.** `visible` is false
  for tabs in a collapsed group, so such a check closes the window while tabs
  remain in a collapsed group. `isOpen` also leaves out closing tabs and the
  Firefox View tab. See `Tabbrowser.#isLastTabInWindow`.
- **Passing `skipPermitUnload` must be preceded by `runBeforeUnloadForTabs`.**
  Otherwise `beforeunload` is bypassed and form data is lost without a prompt.
  See the JSDoc of `Tabbrowser.removeTabs` and `runBeforeUnloadForTabs`.
- **Code in a close path must cope with re-entry.** `permitUnload` can spin
  the event loop while its dialog is up, so another close can arrive for the
  same tab. Check `tab.closing` again after it returns. See
  `Tabbrowser.#beginRemoveTab`.
- **Code reached by closing a window's last tab must handle both outcomes.** The
  window closes when `browser.tabs.closeWindowWithLastTab` is set or the
  window has no visible toolbar (a popup), unless the caller passes
  `closeWindowWithLastTab`; otherwise a new tab replaces the closed one. See
  `Tabbrowser.removeTab` and `removeTabs`.
- **The close path must not force a style or layout flush.** `removeTab`
  otherwise avoids flushing, so a `getAnimations()` call or a computed-style
  read there costs a reflow on every close, worst with many tabs. See
  `Tabbrowser.removeTab`.
