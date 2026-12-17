# Events, progress and tab switching

Code paths are relative to `browser/components/tabbrowser/`. Background:
`docs/tab-events.md`, `docs/progress-listeners.md` and
`docs/async-tab-switcher.md`.

## Tab events

- **A listener for `Tab*` events must register on `gBrowser.tabContainer` or
  `window`, not with `gBrowser.addEventListener`.** That forwards to the tab
  panels, where only `TabSwitched` and `TabSwitchDone` are dispatched, so the
  listener never fires. Conversely, a wait for those two must not listen on
  `tabContainer`. See `docs/tab-events.md` "Where to register".
- **A `TabGrouped` or `TabUngrouped` listener must read the tab from
  `event.detail`, with the `<tab-group>` as `event.target`.** `detail` is the
  tab itself, not `detail.tab`. Extensions consume these events and expect a
  tab, so a change must not dispatch them with a split view wrapper as `detail`.
  See `docs/tab-events.md` "Tab groups".
- **Code that tells a tab's first insertion from a later one must use
  `detail.insertedOnTabCreation`.** See `docs/tab-events.md` "TabOpen against
  TabBrowserInserted".
- **A change to an attribute that other tab UI shows must go through
  `_tabAttrModified` or a setter that calls it.** A plain `setAttribute` leaves
  the all-tabs menu, Firefox View and the extension `tabs.onUpdated` event
  stale. Listeners get no `TabAttrModified` for a closing tab, for
  `pinned` (use `TabPinned`/`TabUnpinned`) or for `pending`. See
  `docs/tab-events.md` "TabAttrModified".

## Progress listeners

- **Per-tab logic must use `addTabsProgressListener`; `addProgressListener`
  only hears the selected browser.** A global listener misses background tabs
  entirely. See `docs/progress-listeners.md` "The two listener types".
- **A tabs progress listener must filter on `webProgress.isTopLevel` and keep
  its handlers cheap.** It runs for every document load and location change,
  subframes included, in every tab of the window. See
  `docs/progress-listeners.md` "What is broadcast".
- **An `onRefreshAttempted` handler must return `true` unless it means to
  cancel the refresh.** Returning `undefined` cancels meta refreshes in every
  tab (a tabs listener) or the selected tab (a global listener). See
  `docs/progress-listeners.md` "What sits between the browser and your
  listener".
- **A global listener must handle a null `aRequest` and a simulated
  notification.** A tab switch replays `onLocationChange` and
  `onSecurityChange`, and `onStateChange` only when the busy state changes, and
  that replay is all a global listener gets for the new tab. A tabs listener
  gets nothing on a switch. See `docs/progress-listeners.md` "What a tab switch
  replays".
- **A tabs listener must tell a new tab's initial `about:blank` from a real
  load itself.** Global listeners get `onUpdateCurrentBrowser` instead, but
  tabs listeners get the real `onStateChange`. See
  `docs/progress-listeners.md` "What sits between the browser and your
  listener".

## Location, security and the address bar

- **Changes to how location and security state reach the toolbar must keep them
  following the selected browser only.** `XULBrowserWindow.onSecurityChange`
  reads `gBrowser.currentURI`, not the notification, so a background tab
  cannot drive the identity block. See
  `browser/base/content/browser.js`.
- **Code must not show a URL or title for a load in progress unless the
  existing checks pass.** The URL shows early only when session history is
  empty and either the opener isn't web-controlled or `checkEmptyPageOrigin`
  passes. Initial `about:blank` location changes are forwarded only with
  `hasContentOpener`. Loosening either lets a page spoof the address bar. See
  `TabProgressListener.onStateChange` and `onLocationChange`.
- **Code that sets `urlbarOverrideValue` must set it on the browser and leave
  clearing to `TabProgressListener`.** That clears it when a started load
  changes location or a top-level load fails; a value kept elsewhere is lost
  on a switch or hides the real URL after navigation. See
  `TabProgressListener.onStateChange` and `onLocationChange`.

## Tab switching

- **Code must not set `docShellIsActive` or `renderLayers` on a tab's browser
  directly; it goes through the switcher (`warmupTab`,
  `activateBrowserForPrintPreview`).** Otherwise the switcher's state map
  disagrees with the browser, and the tab either never unloads or shows blank.
  Code that keeps a background browser rendering must be listed in
  `AsyncTabSwitcher.shouldDeactivateDocShell`.
- **Code that replaces a browser's frame loader must fire
  `MozLayerTreeReady`/`MozLayerTreeCleared` or `TabRemotenessChange`.**
  Otherwise the switcher waits for the tab forever and shows the spinner. See
  `docs/async-tab-switcher.md` "Requirements".
- **Code in `TabSelect` handlers, global progress listeners and
  `updateCurrentBrowser` must stay cheap and must not flush layout.** They run
  synchronously on every tab switch, which Glean times. Don't call an
  expensive getter (e.g. `selectedElements`, `tabsInCollapsedTabGroups`) where
  a property of the tab answers the question. See
  `Tabbrowser.updateCurrentBrowser`.
- **Code that reacts to what is on screen must use `visuallyselected`, and must
  not take `visibilitychange` in content to mean the tab is shown.**
  `selected` and `docShellIsActive` change when the switch is requested,
  `visuallyselected` once the new tab's layers are shown, and a warmed tab
  renders while its docShell is inactive. See `docs/async-tab-switcher.md`
  "Requirements" and `AsyncTabSwitcher.setTabState`.

## Tab and window titles

- **A tab label must be set through `setTabTitle`, `setInitialTabTitle` or
  `setTabLabelForAuthPrompts`, never with `setAttribute("label")`.** Those
  paths trim, replace non-printing titles with the URL, clamp the length (a
  hang guard for huge titles and `data:` URLs), set `labeldirection` for RTL
  titles and fire `TabAttrModified`. See `Tabbrowser.setTabTitle`.
- **Window title changes must keep `#determineContentTitle`'s privacy
  checks.** It honors `privacy.exposeContentTitleInWindow` and its `.pbm`
  variant, prefixes the scheme and host in extension popup and chromeless
  windows, and strips null bytes. See `Tabbrowser.getWindowTitleForBrowser`.
- **Tab strip strings must come from Fluent through `gBrowser.tabLocalization`,
  and code that reads an async-formatted string must await it.** A private
  window's empty tab uses its own string, except in permanent private
  browsing. See `emptyTabTitle` in `content/tabs.mjs`.
