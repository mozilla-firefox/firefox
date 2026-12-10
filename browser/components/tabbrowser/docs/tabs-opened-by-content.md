# Tabs opened by web content

For a page calling `window.open` or when activating a `target="_blank"` link,
Gecko decides whether the result is a tab, a window or the current tab, and then
asks the front end to handle it through
{searchfox}`nsIBrowserDOMWindow <dom/interfaces/base/nsIBrowserDOMWindow.idl>`.
Links handed to Firefox by another application take the same interface. Opening
a tab from chrome code is a different path, covered in {doc}`opening-tabs`.

Firefox implements the interface in
{searchfox}`BrowserDOMWindow.sys.mjs <browser/modules/BrowserDOMWindow.sys.mjs>`,
and each browser window gets its own instance as `window.browserDOMWindow`. A
new tab from a page in a window without a tab strip, such as a popup, goes to a
full browser window ([see
below](#how-the-front-end-places-and-selects-a-new-tab)), and Gecko opens a new
browser window only when there is none. GeckoView and Thunderbird have their own
implementations.

## Who calls which method

| Method | Called when | Called from |
| --- | --- | --- |
| `createContentWindowInFrame` | a page in a content process opens a tab | `ContentParent::CommonCreateWindow`, which handles the content process's request in the parent |
| `createContentWindow` | a page in the parent process opens a tab or loads into its own | `nsContentTreeOwner::ProvideWindow` |
| `createContentWindow` | a load that started in a page moves to a new tab or window, because it switched container or is an attachment | `DocumentLoadListener`'s `SwitchToNewTab` |
| `createContentWindow` | a service worker calls `clients.openWindow()` | `ClientOpenWindowUtils` |
| `openURI` | another application hands Firefox a link | the command-line handler |
| `openURI` | a link opens through a web protocol handler | `WebHandlerApp.sys.mjs` |
| `openURIInFrame` | never | nothing since bug 1800120, which removed its last caller |

The two `create` methods start no load in the content browser they create, and
Gecko loads the URL into it afterwards.

## How Gecko picks a tab, a window or the current tab

The `aWhere` argument is one of the interface's `OPEN_*` constants, and for a
page-initiated open Gecko has already settled it in
`nsWindowWatcher::GetWindowOpenLocation`. In order:

1. A printing request is `OPEN_PRINT_BROWSER`, a hidden browser for print
   preview.
2. A modifier wins. Accel or a middle click (per
   `browser.tabs.opentabfor.middleclick`) gives `OPEN_NEWTAB_BACKGROUND` or
   `OPEN_NEWTAB_FOREGROUND` according to `browser.tabs.loadInBackground`, with
   `Shift` inverting it. `Shift` alone gives `OPEN_NEWWINDOW`, and so does a
   middle click with `browser.tabs.opentabfor.middleclick` off and
   `middlemouse.openNewWindow` on.
3. Otherwise `browser.link.open_newwindow` decides: `3`, the default, is
   `OPEN_NEWTAB`, `2` is `OPEN_NEWWINDOW` and `1` is `OPEN_CURRENTWINDOW`.
4. A `window.open` call can still be sent to a window.
   `browser.link.open_newwindow.restriction` defaults to `2`, which opens a new
   window when the call's features ask for a popup, for example by giving a
   size; `1` opens a window for every `window.open`, and `0` diverts them all
   into tabs. A document picture-in-picture window is always a window.

In fullscreen with `browser.link.open_newwindow.disabled_in_fullscreen` (on by
default only on macOS), an open that step 3 or 4 would send to a new window goes
to a tab instead.

`OPEN_CURRENTWINDOW` never reaches the front end from a content process:
`BrowserChild::ProvideWindow` hands back the opener's own browsing context. A
new window from a content process doesn't reach it either, since Gecko opens the
window itself. So for a `window.open` or `target="_blank"` in a remote page, the
front end sees the three new-tab values and the print browser, and nothing else.
`SwitchToNewTab` is different: it passes the value of
`browser.link.open_newwindow`, so it can ask for `OPEN_NEWWINDOW`, and the front
end then opens the window itself.

## How the front end places and selects a new tab

`OPEN_NEWTAB` opens in the background only if
`browser.tabs.loadDivertedInBackground` is set, which it is not by default.
`OPEN_NEWTAB_BACKGROUND` and `OPEN_NEWTAB_FOREGROUND` say so explicitly, and
`OPEN_NEWTAB_AFTER_CURRENT` inserts the tab next to the selected one with
`addAdjacentTab`.

**The tab goes to the opener window only if that browser window has a tab
strip.** A popup (a window opened with its toolbar hidden), a taskbar tab or a
mini window sends the tab to the most recent browser window of the same
privateness, found through {doc}`/browser/BrowserWindowTracker`, and focuses
that window. When there is no such window, the method returns `null` and Gecko
opens a new window instead.

The opener's `<browser>` is passed to `addTab` as `openerBrowser`, so the new
tab's opener is the tab the page ran in. That places it next to the opener as a
related tab (per `browser.tabs.insertRelatedAfterCurrent`) and makes the opener
its owner, the tab selected again when it closes. The new tab also takes the
opener's container and private state from the opener's origin attributes.

## Links from other applications

A link from another application arrives as an `openURI` call with the
`OPEN_EXTERNAL` flag, through `handURIToExistingBrowser` in
{searchfox}`BrowserContentHandler.sys.mjs <browser/components/BrowserContentHandler.sys.mjs>`,
which picks the most recent non-private browser window, or a pending one during
startup, and opens a new window when there is neither. External opens differ in
four ways:

- `OPEN_DEFAULTWINDOW` resolves through
  `browser.link.open_newwindow.override.external` before
  `browser.link.open_newwindow`. The `externalLinkHandling` Nimbus feature reads
  that pref as its fallback, and its values include `7`,
  `OPEN_NEWTAB_AFTER_CURRENT`, which the "Open links from apps next to your
  active tab" setting writes.
- The container is guessed from the URL with
  `URILoadingHelper.guessUserContextId`, unless
  `browser.link.force_default_user_context_id_for_external_opens` is set.
- A `chrome:` URI is refused; use the `--chrome` command-line flag.
- An empty URI or `about:blank`, unless the tab is to open in the background,
  opens an ordinary new tab with the address bar focused.

## Tests

{searchfox}`browser_BrowserDOMWindow_openURI.js <browser/modules/test/browser/browser_BrowserDOMWindow_openURI.js>`
calls `openURI` directly. The tabbrowser tests
{searchfox}`browser_openURI_background.js <browser/components/tabbrowser/test/browser/tabs/browser_openURI_background.js>`
and
{searchfox}`browser_tabs_openURI_after_current.js <browser/components/tabbrowser/test/browser/tabs/browser_tabs_openURI_after_current.js>`
cover the background and adjacent-tab cases.
