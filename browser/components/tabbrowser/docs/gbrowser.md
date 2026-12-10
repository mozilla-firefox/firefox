# gBrowser

{searchfox}`Tabbrowser.sys.mjs <browser/components/tabbrowser/Tabbrowser.sys.mjs>` defines the `Tabbrowser` class, shared across windows: as a system module it loads once per process, so there is one `Tabbrowser` class for the whole browser. The `Tabbrowser` manages tabs and provides an interface to operate on tabs. It also manages the underlying infrastructure for switching tabs, adding tabs, removing tabs, knowing about tab switches, etc. Each window creates its own `Tabbrowser` instance during startup and exposes that instance in the window scope as `gBrowser`.

Front-end browser code running outside of a browser window can use {doc}`/browser/BrowserWindowTracker` to find one and access its `gBrowser`.

## What lives where

The tabbrowser's code is split three ways, by how many copies of it exist:

- **`Tabbrowser.sys.mjs` and the other system modules** in
  `browser/components/tabbrowser/` load once, in the parent process.
  `Tabbrowser` keeps its per-window state on the instance, and the other modules
  there, such as `AsyncTabSwitcher.sys.mjs` and `TabUnloader.sys.mjs`, hold
  logic every window shares.
- **The custom elements in `content/`** are per-window modules, loaded into each
  browser window by
  {searchfox}`browser-main.js <browser/base/content/browser-main.js>`.
  `<tabbrowser-tab>` in `tab.mjs` is a tab and `<tabbrowser-tabs>` in `tabs.mjs`
  is the tab strip, reachable as `gBrowser.tabContainer`; `<tab-group>` and
  `<tab-split-view-wrapper>` sit between them.
- **Window globals** from `content/` are per-window modules too, defined as lazy
  getters in {searchfox}`browser.js <browser/base/content/browser.js>`:
  `TabContextMenu`, `ctrlTab`, `gTabsPanel` for the all-tabs menu, `StatusPanel`
  and `TabBarVisibility`. New code like this belongs in a system module, which
  can still take the window as an argument or have a class instantiated per
  window. A per-window module suits code that uses the window's scope, such as
  other `browser.js` globals, so often that living in it is simpler.

{searchfox}`BrowserComponents.manifest <browser/components/BrowserComponents.manifest>`
maps the `browser-window-domcontentloaded-tabbrowser` category to
`Tabbrowser.create`, which assigns `window.gBrowser`, and
`browser-window-unload-tabbrowser` to `Tabbrowser.destroy`.
The `browser-window-domcontentloaded-before-tabbrowser` category runs before
that one and sets up `window.browserDOMWindow` ({doc}`tabs-opened-by-content`),
which has to exist before the window creates its first remote browser.

## What does the name gBrowser stand for?

What does the *g* in `gBrowser` stand for? It's an old Mozilla convention and *g* stands for *global*. It's a way of indicating inside of the variable name that something is globally scoped. In this case it is global to the browser window and every single tab of the window will be managed through that window's `gBrowser`.

What does the *browser* in `gBrowser` stand for? *browser* is an element that knows how to render web content. At some point in its lineage, Firefox didn't have tabs. There was one browser per window, and that individual browser was called `gBrowser`. Today's `gBrowser` forwards a number of calls to the current `selectedBrowser`, which is an actual `<xul:browser>` element.

## Relationship between browser and gBrowser

`<xul:browser>` is a XUL element that can load web pages, make HTTP requests and respond accordingly. It is conceptually similar to an `iframe` except that it contains additional methods and has elevated privileges. In Firefox, each tab is associated with one `<xul:browser>`, and `gBrowser` owns all of the browsers.
