/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_setup(async () => {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.openTabsPanel.enabled", true],
      ["sidebar.openTabsPanel.sortOption", "tabStripOrder"],
    ],
  });
});

async function openTabs(names) {
  const tabs = [];
  for (const name of names) {
    tabs.push(
      await BrowserTestUtils.openNewForegroundTab(
        gBrowser,
        `data:text/html,<title>${name}</title>`
      )
    );
  }
  gBrowser.selectedTab = gBrowser.tabs[0];
  return tabs;
}

async function showOpenTabsPanel() {
  await SidebarTestUtils.showPanel(window, "viewOpenTabsSidebar");
  return SidebarController.browser.contentDocument.querySelector(
    "sidebar-opentabs"
  );
}

function getWindowCard(component) {
  return component.shadowRoot.querySelector(".window-card");
}

function getTabGroupEl(component, label) {
  return [
    ...getWindowCard(component).querySelectorAll(":scope > sidebar-tab-group"),
  ].find(el => el.label == label);
}

function getSections(component) {
  const sections = getWindowCard(component).querySelectorAll(
    ":scope > sidebar-tab-list, :scope > sidebar-tab-group"
  );
  return Array.from(sections, el => {
    const list = el.querySelector("sidebar-tab-list") ?? el;
    return {
      group: el.localName == "sidebar-tab-group" ? el.label : null,
      tabs: Array.from(list.rowEls, row => row.tabElement.label),
    };
  });
}

async function assertSections(component, expected, message) {
  await TestUtils.waitForCondition(
    () => JSON.stringify(getSections(component)) == JSON.stringify(expected),
    message
  );
  Assert.deepEqual(getSections(component), expected, message);
}

async function cleanUp(tabs) {
  for (const group of [...gBrowser.tabGroups]) {
    await gBrowser.removeTabGroup(group);
  }
  for (const tab of tabs) {
    if (tab.isConnected) {
      BrowserTestUtils.removeTab(tab);
    }
  }
  SidebarTestUtils.closePanel(window);
}

add_task(async function test_tab_groups_render_in_sections() {
  const tabs = await openTabs(["A1", "A2", "Mid", "B1"]);
  const [a1, a2, , b1] = tabs;
  gBrowser.addTabGroup([a1, a2], {
    label: "Alpha",
    color: "blue",
    insertBefore: a1,
  });
  gBrowser.addTabGroup([b1], {
    label: "Beta",
    color: "red",
    insertBefore: b1,
  });

  const component = await showOpenTabsPanel();
  await assertSections(
    component,
    [
      { group: null, tabs: [gBrowser.tabs[0].label] },
      { group: "Alpha", tabs: ["A1", "A2"] },
      { group: null, tabs: ["Mid"] },
      { group: "Beta", tabs: ["B1"] },
    ],
    "Groups and ungrouped tabs are split into sections in tab strip order."
  );

  const alpha = getTabGroupEl(component, "Alpha");
  const beta = getTabGroupEl(component, "Beta");
  Assert.equal(alpha.color, "blue", "Group has its color.");
  Assert.equal(beta.color, "red", "Group has its color.");
  Assert.ok(alpha.expanded && beta.expanded, "Groups are expanded.");

  await cleanUp(tabs);
});

add_task(async function test_tab_groups_keyboard_navigation() {
  const tabs = await openTabs(["A1", "A2", "Mid"]);
  const [a1, a2] = tabs;
  const tabGroup = gBrowser.addTabGroup([a1, a2], {
    label: "Alpha",
    insertBefore: a1,
  });

  const component = await showOpenTabsPanel();
  const { contentWindow } = SidebarController.browser;
  await assertSections(
    component,
    [
      { group: null, tabs: [gBrowser.tabs[0].label] },
      { group: "Alpha", tabs: ["A1", "A2"] },
      { group: null, tabs: ["Mid"] },
    ],
    "Sections are rendered."
  );
  const card = getWindowCard(component);
  const groupEl = getTabGroupEl(component, "Alpha");
  const [firstList, groupList, midList] = card.querySelectorAll(
    ":scope > sidebar-tab-list, :scope > sidebar-tab-group > sidebar-tab-list"
  );

  card.summaryEl.focus();
  await focusWithKeyboard(firstList.rowEls[0], "KEY_ArrowDown", contentWindow);
  await focusWithKeyboard(groupEl.summaryEl, "KEY_ArrowDown", contentWindow);
  await focusWithKeyboard(groupList.rowEls[0], "KEY_ArrowDown", contentWindow);
  await focusWithKeyboard(groupEl.summaryEl, "KEY_ArrowLeft", contentWindow);

  EventUtils.synthesizeKey("KEY_ArrowLeft", {}, contentWindow);
  await TestUtils.waitForCondition(
    () => !groupEl.expanded && tabGroup.collapsed,
    "ArrowLeft on the label collapses the group."
  );
  await focusWithKeyboard(midList.rowEls[0], "KEY_ArrowDown", contentWindow);
  await focusWithKeyboard(groupEl.summaryEl, "KEY_ArrowUp", contentWindow);

  EventUtils.synthesizeKey("KEY_ArrowRight", {}, contentWindow);
  await TestUtils.waitForCondition(
    () => groupEl.expanded && !tabGroup.collapsed,
    "ArrowRight on the label expands the group."
  );
  await focusWithKeyboard(groupList.rowEls[0], "KEY_ArrowRight", contentWindow);

  await cleanUp(tabs);
});

add_task(async function test_tab_groups_react_to_tab_strip() {
  const tabs = await openTabs(["A1", "A2", "Mid"]);
  const [a1, a2, mid] = tabs;
  const component = await showOpenTabsPanel();
  await assertSections(
    component,
    [{ group: null, tabs: [gBrowser.tabs[0].label, "A1", "A2", "Mid"] }],
    "No groups at first."
  );

  const tabGroup = gBrowser.addTabGroup([a1, a2], {
    label: "Alpha",
    color: "blue",
    insertBefore: a1,
  });
  await assertSections(
    component,
    [
      { group: null, tabs: [gBrowser.tabs[0].label] },
      { group: "Alpha", tabs: ["A1", "A2"] },
      { group: null, tabs: ["Mid"] },
    ],
    "Creating a group adds it."
  );

  tabGroup.label = "Renamed";
  tabGroup.color = "red";
  await TestUtils.waitForCondition(
    () => getTabGroupEl(component, "Renamed")?.color == "red",
    "Renaming and recoloring the group updates it."
  );

  gBrowser.moveTabToExistingGroup(mid, tabGroup);
  await assertSections(
    component,
    [
      { group: null, tabs: [gBrowser.tabs[0].label] },
      { group: "Renamed", tabs: ["A1", "A2", "Mid"] },
    ],
    "Adding a tab to the group moves it into the group."
  );

  gBrowser.ungroupTab(a1);
  await assertSections(
    component,
    [
      { group: null, tabs: [gBrowser.tabs[0].label] },
      { group: "Renamed", tabs: ["A2", "Mid"] },
      { group: null, tabs: ["A1"] },
    ],
    "Ungrouping a tab moves it out of the group."
  );

  tabGroup.collapsed = true;
  await TestUtils.waitForCondition(
    () => !getTabGroupEl(component, "Renamed").expanded,
    "Collapsing the group in the tab strip collapses it."
  );
  tabGroup.collapsed = false;
  await TestUtils.waitForCondition(
    () => getTabGroupEl(component, "Renamed").expanded,
    "Expanding the group in the tab strip expands it."
  );

  await gBrowser.removeTabGroup(tabGroup);
  await assertSections(
    component,
    [{ group: null, tabs: [gBrowser.tabs[0].label, "A1"] }],
    "Removing the group removes it and its tabs."
  );

  await cleanUp(tabs);
});
