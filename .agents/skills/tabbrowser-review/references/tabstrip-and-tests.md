# Tab strip and tests

Code paths are relative to `browser/components/tabbrowser/`. Background:
`docs/tab-events.md` "Tab groups" and "Split view", and the JSDoc in the
`content/` elements.

## Tab order and tab lists

- **Code that iterates tabs must pick the list on purpose.** `gBrowser.tabs`
  holds every tab, including closing tabs and the Firefox View tab; `openTabs`
  drops those; `nonHiddenTabs` also drops hidden tabs; `visibleTabs` keeps only
  tabs that `tab.visible` allows, which in a collapsed group are what
  `isTabVisibleInGroup` keeps (the selected tab, multiselected tabs and the
  active split view). The wrong list acts on a closing, hidden or collapsed
  tab, or on Firefox View. See the getters of those names in
  `Tabbrowser.sys.mjs` and `content/tabgroup.mjs` `isTabVisibleInGroup`.
- **A change to anything `tab.visible` depends on must invalidate the cached
  lists (`_invalidateCachedTabs`, `_invalidateCachedVisibleTabs`).** The
  inputs are `hidden`, `closing`, the group's `collapsed`, being dragged,
  `selected`, `multiselected` and the split view's `hasActiveTab`. A stale
  cache leaves `visibleTabs`, `ariaFocusableItems` and the drag targets wrong
  after a collapse or a selection change in a collapsed group. See
  `content/tabs.mjs` `_invalidateCachedVisibleTabs` and `content/tab.mjs`
  `visible`.
- **Code must check `tab.visible` before reading `tab.elementIndex`, and must
  not mix `elementIndex` with `_tPos`/tab indexes.** `elementIndex` throws for
  a tab that isn't visible, and it counts a group label and a split view as one
  element each, so mixing the two puts a drop or adopt position off by one
  next to groups and split views. See `content/tab.mjs` `elementIndex` and the
  JSDoc of `Tabbrowser.moveTabTo`.
- **Tabs, groups and split views must be moved through `moveTabTo`,
  `moveTabBefore`/`moveTabAfter` or the elements' own methods, as a unit and
  never one by one in a loop or by inserting DOM nodes from outside the
  tabbrowser.** A raw DOM move fires no `TabMove` or `TabGroupMoved`, leaves
  the tab indexes and caches stale, and can leave a split view or group in a
  state its own code never produces. Each move renumbers every tab, so a
  per-tab loop is quadratic. `moveTabTo` clamps the index to `pinnedTabCount`
  and `adoptTab` derives `pinned` from the drop index, so a new move path must
  not put a pinned tab among unpinned tabs or the reverse. See
  `Tabbrowser.moveTabTo` and `adoptTab`.
- **A change that routes another event or case to `TabsList._refreshDOM` must
  be worth a rebuild.** It rebuilds every row of the open all tabs menu and
  its hidden tabs lists, while `TabAttrModified`, `TabMove` and `TabClose`
  update one row, except where `_addTab` falls back to a rebuild for a tab
  next to or inside a group. See `handleEvent` in `TabsList.sys.mjs`.

## Pinned and hidden tabs

- **Code that puts a tab into a group or split view must handle pinned tabs on
  purpose.** `MozTabbrowserTabGroup.addTabs` unpins them,
  `moveTabToExistingGroup` and `moveTabToSplitView` skip them silently, and
  `MozTabSplitViewWrapper.addTabs` stops at the first pinned tab. A selection
  with a pinned tab in it ends up partly grouped or as a one-tab split view.
  See `content/tabgroup.mjs` and `content/tabsplitview.mjs` `addTabs`.
- **Callers of `hideTab` must check `tab.hidden` afterwards.** It does nothing
  for a pinned, selected or closing tab or one sharing a camera, microphone or
  screen. See `Tabbrowser.hideTab`.

## Tab groups

- **Callers of `removeTabGroup` must await it.** It runs `beforeunload` for
  the group's tabs first, and on cancel the group stays open. See
  `Tabbrowser.removeTabGroup`.
- **Code must not expect `TabGroupRemoved` or a split view's removal right
  after its last tab leaves.** Both happen in a MutationObserver callback. See
  `content/tabgroup.mjs` and `content/tabsplitview.mjs` `#observeTabChanges`.
- **`getAllTabGroups` and `getTabGroupById` callers must expect open groups in
  windows of the same privateness only, not saved groups.** See the JSDoc of
  both in `Tabbrowser.sys.mjs`.
- **Code must read a group's name from `group.label` or `group.name`, not the
  attribute.** An empty name is stored as U+200B in the attribute, where
  `label` returns "". The shown default is `defaultGroupName`, from Fluent.
  See `content/tabgroup.mjs` `label`.

## Split view and multiselection

- **Code that walks selected or context tabs must handle any mix of tabs and
  split view wrappers, including several split views and tabs in groups.** A
  context menu command must act on all of `TabContextMenu.contextTabs`, with
  each group or split view counted once, not on the tab that was right-clicked.
  See `Tabbrowser.selectedElements` and `content/tab-context-menu.mjs`.
- **Tabs must leave a split view through `MozTabSplitViewWrapper.unsplitTabs`,
  not by being moved out of it.** The observer reads one remaining tab as
  "the other closed" and records the wrong trigger. See
  `content/tabsplitview.mjs` `#observeTabChanges`.
- **Split view activate, deactivate and removal listeners must tolerate a DOM
  move of the wrapper.** Its connected and disconnected callbacks fire them
  when it is reparented (e.g. into a group), and activation fires again on
  every selection inside the view. See `content/tabsplitview.mjs`.
- **Expensive multiselection work must go in `#endMultiSelectChange`, not in
  `addToMultiSelectedTabs` or `removeFromMultiSelectedTabs`.** Those run once
  per tab in a loop; `TabMultiSelect` fires once per batch. See the JSDoc of
  both in `Tabbrowser.sys.mjs`.

## Drag and drop

- **Drag handlers must work for a drag that isn't of tabs (a link, a URL from
  another app).** The tab-drag fields of the drag data are absent then. They
  must not mutate the drag data's arrays in place either, since every handler
  shares them. See `content/drag-and-drop.mjs`.
- **Every way a drag can end must reset the moving-tab and group-drag state.**
  A missed reset leaves the tab strip without pointer events. See
  `content/drag-and-drop.mjs` `#startStaleDragCheck`.
- **`dragover` code must read geometry without flushing
  (`getBoundsWithoutFlushing`), and must use `elementToMove(el)` for spatial
  reads.** A flush on every `dragover` janks the drag; a group's moving element
  is its label container. See `content/drag-and-drop.mjs` `elementToMove`.

## Accessibility

- **Group and split view changes must keep `aria-level`, `aria-posinset`,
  `aria-setsize` and `aria-hidden` right for a tab in both a group and a split
  view.** Leaving one must not reset what the other set. See `content/tab.mjs`
  `#updateOnTabUnsplit` and `#updateOnTabUngrouped`.
- **Accessible names built from a tab's label must update when the label
  changes.** The split-view `aria-label` from `updateSplitViewAriaLabel`
  currently doesn't refresh on a label change. See `content/tab.mjs`
  `updateSplitViewAriaLabel`.
- **New keyboard navigation must go through `ariaFocusableItems`, not
  `advanceSelectedTab`.** The latter selects tabs only and skips group labels.
  See `content/tabs.mjs` `advanceSelectedItem`.

## Tests

The axis rule in `index.md` applies to every test here.

- **A fix must come with a test that fails without it.** A test that waits
  out a state must say why the wait is needed, since a user can hit that state
  too.
- **A new test must be added to the directory's `browser.toml`.** Tab group,
  split view and multiselection tests go in `test/browser/tabs/`, where an
  entry tagged `tags = "vertical-tabs"` also runs with vertical tabs; drag
  tests go in `test/browser/dragdrop/`, which has no such variant, so a drag
  test covers vertical tabs itself. See both `browser.toml` files.
- **Tests must wait with the helper that matches the state.**
  `BrowserTestUtils.addTab` doesn't wait for the load, and
  `BrowserTestUtils.removeTab` waits for nothing; `switchTab` waits for
  `TabSwitched`, or `TabSwitchDone` when the document is hidden or
  `test.wait300msAfterTabSwitch` is set. `waitForLocationChange` uses a tabs
  progress listener, so it never resolves on a switch. For groups use
  `TabGroupTestUtils` (`toggleCollapsed`, `removeTabGroup`,
  `saveAndCloseTabGroup`). See
  `testing/mochitest/BrowserTestUtils/BrowserTestUtils.sys.mjs`,
  `test/TabGroupTestUtils.sys.mjs` and `docs/progress-listeners.md` "Waiting
  for progress in a test".
- **Tests must clean up groups.** A window closed with open groups saves them,
  so call `forgetSavedTabGroups` afterwards. See
  `test/TabGroupTestUtils.sys.mjs`.
