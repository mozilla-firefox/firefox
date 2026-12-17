"use strict";

// This test checks whether the sidebar color properties work.
const LIGHT_SALMON = "#ffa07a";

// Schedule reset to the initial sidebar state after the test.
const { SidebarTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/SidebarTestUtils.sys.mjs"
);
SidebarTestUtils.init(this);
SidebarTestUtils.restoreStateAtCleanup(window);

registerCleanupFunction(() => {
  Services.prefs.clearUserPref(
    "browser.toolbarbuttons.introduced.sidebar-button"
  );
});

async function mouseOverSidebarToExpand(reversedPosition = false) {
  EventUtils.synthesizeMouse(
    SidebarController.sidebarContainer,
    reversedPosition ? window.innerWidth : 1,
    150,
    {
      type: "mousemove",
    }
  );

  info(
    `Waiting for the sidebar launcher to be expanded and have the correct border-${reversedPosition ? "start" : "end"} color`
  );

  await BrowserTestUtils.waitForMutationCondition(
    SidebarController.sidebarContainer,
    { attributes: true },
    async () => {
      await SidebarController.waitUntilStable();
      let sidebarLauncherCS = window.getComputedStyle(
        SidebarController.sidebarMain
      );
      let sidebarLauncherBorder = reversedPosition
        ? sidebarLauncherCS.borderInlineStartColor
        : sidebarLauncherCS.borderInlineEndColor;
      return (
        SidebarController.sidebarContainer.hasAttribute(
          "sidebar-launcher-expanded"
        ) &&
        SidebarController.sidebarMain.expanded &&
        SidebarController._state.launcherExpanded &&
        sidebarLauncherBorder == hexToCSS(LIGHT_SALMON)
      );
    }
  );
}
/**
 * Test whether the selected browser has the sidebar theme applied
 *
 * @param {object} theme that is applied
 * @param {boolean} isBrightText whether the text color is light
 */
async function test_sidebar_theme(theme, isBrightText) {
  let extension = ExtensionTestUtils.loadExtension({
    manifest: {
      theme,
    },
  });

  const sidebarBrowser = document.getElementById("sidebar");
  const sidebarBox = document.getElementById("sidebar-box");
  const browserRoot = document.documentElement;
  const content = SidebarController.browser.contentWindow;
  const root = content.document.documentElement;

  ok(
    !browserRoot.hasAttribute("lwt-sidebar"),
    "Browser should not have lwt-sidebar attribute"
  );
  ok(
    !root.hasAttribute("lwt-sidebar"),
    "Root should not have lwt-sidebar attribute"
  );
  ok(
    !browserRoot.hasAttribute("lwt-sidebar-highlight"),
    "Browser should not have lwt-sidebar-brighttext attribute"
  );
  ok(
    !root.hasAttribute("lwt-sidebar-highlight"),
    "Sidebar should not have lwt-sidebar-highlight attribute"
  );

  const rootCS = content.getComputedStyle(root);
  const originalBackground = rootCS.backgroundColor;
  const originalColor = rootCS.color;

  // ::-moz-tree-row(selected, focus) computed style can't be accessed, so we create a fake one.
  const highlightCS = {
    get backgroundColor() {
      // Standardize to rgb like other computed style.
      let color = rootCS.getPropertyValue(
        "--lwt-sidebar-highlight-background-color"
      );
      let [r, g, b] = color
        .replace("rgba(", "")
        .split(",")
        .map(channel => parseInt(channel, 10));
      return `rgb(${r}, ${g}, ${b})`;
    },

    get color() {
      let color = rootCS.getPropertyValue("--lwt-sidebar-highlight-text-color");
      let [r, g, b] = color
        .replace("rgba(", "")
        .split(",")
        .map(channel => parseInt(channel, 10));
      return `rgb(${r}, ${g}, ${b})`;
    },
  };
  const originalHighlightBackground = highlightCS.backgroundColor;
  const originalHighlightColor = highlightCS.color;

  await extension.startup();

  Services.ppmm.sharedData.flush();

  const actualBackground = hexToCSS(theme.colors.sidebar) || originalBackground;
  const actualColor = hexToCSS(theme.colors.sidebar_text) || originalColor;
  const actualHighlightBackground =
    hexToCSS(theme.colors.sidebar_highlight) || originalHighlightBackground;
  const actualHighlightColor =
    hexToCSS(theme.colors.sidebar_highlight_text) || originalHighlightColor;
  const isCustomHighlight = !!theme.colors.sidebar_highlight_text;
  const isCustomSidebar = !!theme.colors.sidebar_text;

  is(
    browserRoot.hasAttribute("lwt-sidebar"),
    isCustomSidebar,
    `Browser should${!isCustomSidebar ? " not" : ""} have lwt-sidebar attribute`
  );
  is(
    root.hasAttribute("lwt-sidebar"),
    isCustomSidebar,
    `Sidebar should${!isCustomSidebar ? " not" : ""} have lwt-sidebar attribute`
  );
  if (isCustomSidebar) {
    // Quite confusingly, getAttribute() on XUL elements for attributes that
    // are not present has different behavior to HTML (empty string vs. null).
    is(
      root.getAttribute("lwt-sidebar"),
      browserRoot.getAttribute("lwt-sidebar"),
      `Sidebar lwt-sidebar attribute should match browser`
    );
  }
  is(
    browserRoot.getAttribute("lwt-sidebar") == "dark",
    isBrightText,
    `Browser should${
      !isBrightText ? " not" : ""
    } have lwt-sidebar="dark" attribute`
  );
  is(
    root.hasAttribute("lwt-sidebar-highlight"),
    isCustomHighlight,
    `Sidebar should${
      !isCustomHighlight ? " not" : ""
    } have lwt-sidebar-highlight attribute`
  );

  if (isCustomSidebar) {
    const sidebarBoxCS = window.getComputedStyle(
      Services.prefs.getBoolPref("sidebar.revamp") ? sidebarBrowser : sidebarBox
    );
    is(
      sidebarBoxCS.backgroundColor,
      actualBackground,
      "Sidebar box background should be set."
    );
    is(
      sidebarBoxCS.color,
      actualColor,
      "Sidebar box text color should be set."
    );
    is(
      rootCS.backgroundColor,
      "rgba(0, 0, 0, 0)",
      "Sidebar background should be transparent (and let the sidebar-box background show through)."
    );
    is(rootCS.color, actualColor, "Sidebar text color should be set.");
  }
  is(
    highlightCS.backgroundColor,
    actualHighlightBackground,
    "Sidebar highlight background color should be set."
  );
  is(
    highlightCS.color,
    actualHighlightColor,
    "Sidebar highlight text color should be set."
  );

  await extension.unload();

  Services.ppmm.sharedData.flush();

  ok(
    !browserRoot.hasAttribute("lwt-sidebar"),
    "Browser should not have lwt-sidebar attribute"
  );
  ok(
    !root.hasAttribute("lwt-sidebar"),
    "Sidebar should not have lwt-sidebar attribute"
  );
  ok(
    !root.hasAttribute("lwt-sidebar-highlight"),
    "Sidebar should not have lwt-sidebar-highlight attribute"
  );

  is(
    rootCS.backgroundColor,
    originalBackground,
    "Sidebar background should be reset."
  );
  is(rootCS.color, originalColor, "Sidebar text color should be reset.");
  is(
    highlightCS.backgroundColor,
    originalHighlightBackground,
    "Sidebar highlight background color should be reset."
  );
  is(
    highlightCS.color,
    originalHighlightColor,
    "Sidebar highlight text color should be reset."
  );
}

async function check_themes() {
  for (let command of ["viewBookmarksSidebar", "viewHistorySidebar"]) {
    info("Executing command: " + command);

    await SidebarController.show(command);

    await test_sidebar_theme(
      {
        colors: {
          sidebar: "#fafad2", // lightgoldenrodyellow
          sidebar_text: "#2f4f4f", // darkslategrey
        },
      },
      false
    );

    await test_sidebar_theme(
      {
        colors: {
          sidebar: "#8b4513", // saddlebrown
          sidebar_text: "#ffa07a", // lightsalmon
        },
      },
      true
    );

    await test_sidebar_theme(
      {
        colors: {
          sidebar: "#fffafa", // snow
          sidebar_text: "#663399", // rebeccapurple
          sidebar_highlight: "#7cfc00", // lawngreen
          sidebar_highlight_text: "#ffefd5", // papayawhip
        },
      },
      false
    );

    await test_sidebar_theme(
      {
        colors: {
          sidebar_highlight: "#a0522d", // sienna
          sidebar_highlight_text: "#fff5ee", // seashell
        },
      },
      false
    );
  }
}
add_task(async function test_support_sidebar_colors() {
  await SpecialPowers.pushPrefEnv({
    set: [["sidebar.revamp", true]],
  });
  await check_themes();
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_open_tabs_selected_row_uses_sidebar_highlight() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.revamp", true],
      ["sidebar.openTabsPanel.enabled", true],
    ],
  });
  const highlight = "#7cfc00"; // lawngreen
  const highlightText = "#663399"; // rebeccapurple

  const backgroundTab = BrowserTestUtils.addTab(gBrowser, "about:blank");

  await SidebarTestUtils.showPanel(window, "viewOpenTabsSidebar");
  const content = SidebarController.browser.contentWindow;
  const component = content.document.querySelector("sidebar-opentabs");
  const tabList = await TestUtils.waitForCondition(
    () => component.shadowRoot.querySelector("sidebar-tab-list"),
    "Tab list is rendered"
  );
  const findRow = () =>
    [...(tabList.rowEls ?? [])].find(
      rowEl => rowEl.tabElement === backgroundTab
    );
  // Row guids are regenerated whenever the open tabs list re-renders, which
  // drops any selection, so (re)select the row until it is seen as selected
  // and read its colors in that same pass.
  const getSelectedRowColors = () =>
    TestUtils.waitForCondition(() => {
      const row = findRow();
      if (!row) {
        return null;
      }
      if (!row.hasAttribute("selected")) {
        component.treeView.selectRowInList(tabList, row.guid);
        return null;
      }
      if (row.getAnimations().length) {
        return null;
      }
      const { backgroundColor, color } = content.getComputedStyle(row);
      return { backgroundColor, color };
    }, "Background tab row is selected");

  const defaultColors = await getSelectedRowColors();

  const extension = ExtensionTestUtils.loadExtension({
    manifest: {
      theme: {
        colors: {
          sidebar_highlight: highlight,
          sidebar_highlight_text: highlightText,
        },
      },
    },
  });
  await extension.startup();
  Services.ppmm.sharedData.flush();

  let colors = await getSelectedRowColors();
  is(
    colors.backgroundColor,
    hexToCSS(highlight),
    "Selected row background uses the theme's sidebar_highlight."
  );
  is(
    colors.color,
    hexToCSS(highlightText),
    "Selected row text uses the theme's sidebar_highlight_text."
  );

  await extension.unload();
  Services.ppmm.sharedData.flush();

  colors = await getSelectedRowColors();
  Assert.deepEqual(
    colors,
    defaultColors,
    "Selected row colors are restored once the theme is unloaded."
  );

  BrowserTestUtils.removeTab(backgroundTab);
  SidebarTestUtils.closePanel(window);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_support_sidebar_border_color() {
  await SpecialPowers.pushPrefEnv({
    set: [["sidebar.revamp", true]],
  });
  const command = "viewHistorySidebar";
  info("Executing command: " + command);

  await SidebarController.show(command);

  const extension = ExtensionTestUtils.loadExtension({
    manifest: {
      theme: {
        colors: {
          sidebar_border: LIGHT_SALMON,
        },
      },
    },
  });

  await extension.startup();

  const sidebarPanel = document.getElementById("sidebar-box");
  const sidebarPanelCS = window.getComputedStyle(sidebarPanel);

  is(
    sidebarPanelCS.borderBlockStartColor,
    hexToCSS(LIGHT_SALMON),
    "The card border of the history sidebar panel should be colored properly"
  );

  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.verticalTabs", true],
      ["sidebar.visibility", "expand-on-hover"],
    ],
  });

  // We only apply the border color to the launcher for expand on hover since it can overlap an open
  // sidebar panel making it difficult to distinguish where one surface ends and the other begins.
  await mouseOverSidebarToExpand();

  // Move sidebar to the right and wait for the correct conditions (expanded and border)
  SidebarController.reversePosition();
  await mouseOverSidebarToExpand(true);

  // cleanup
  SidebarController.reversePosition();
  await extension.unload();
  await SpecialPowers.popPrefEnv();
  await SpecialPowers.popPrefEnv();
});
