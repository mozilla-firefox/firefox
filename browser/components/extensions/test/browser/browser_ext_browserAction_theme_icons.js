"use strict";

const { CustomTitlebar } = ChromeUtils.importESModule(
  "moz-src:///browser/modules/CustomTitlebar.sys.mjs"
);

const LIGHT_THEME_COLORS = {
  frame: "#FFF",
  tab_background_text: "#000",
};

const DARK_THEME_COLORS = {
  frame: "#000",
  tab_background_text: "#FFF",
};

const TOOLBAR_MAPPING = {
  navbar: "nav-bar",
  tabstrip: "TabsToolbar",
};

const DEFAULT_ICON = "default.png";
const LIGHT_THEME_ICON = "black.png";
const DARK_THEME_ICON = "white.png";

add_setup(async function pin_light_system_theme() {
  // The unified extensions panel follows the system color scheme when the
  // theme has no popup colors, so we pin the Firefox instance in light mode
  // to ensure the test will run with the same setup also when the operating
  // system may have dark mode enabled.
  await SpecialPowers.pushPrefEnv({
    set: [["ui.systemUsesDarkTheme", 0]],
  });
});

async function testBrowserAction(extension, expectedIcon) {
  const browserActionWidget = getBrowserActionWidget(extension);
  await promiseAnimationFrame();
  const browserActionButton = browserActionWidget
    .forWindow(window)
    .node.querySelector(".unified-extensions-item-action-button");
  const image = getListStyleImage(browserActionButton);
  ok(
    image?.includes(expectedIcon),
    `Expected browser action icon (${image}) to be ${expectedIcon}`
  );
}

async function testStaticTheme(options) {
  const {
    themeData,
    themeIcons,
    withDefaultIcon,
    expectedIcon,
    expectedLwtPopupAttribute,
    defaultArea = "navbar",
  } = options;

  const manifest = {
    browser_action: {
      theme_icons: themeIcons,
      default_area: defaultArea,
    },
  };

  if (withDefaultIcon) {
    manifest.browser_action.default_icon = DEFAULT_ICON;
  }

  const extension = ExtensionTestUtils.loadExtension({ manifest });

  await extension.startup();

  // Ensure we show the menupanel at least once. This makes sure that the
  // elements we're going to query the style of are in the flat tree.
  if (defaultArea == "menupanel") {
    const shown = BrowserTestUtils.waitForPopupEvent(
      window.gUnifiedExtensions.panel,
      "shown"
    );
    window.gUnifiedExtensions.togglePanel();
    await shown;
  }

  // Confirm that the browser action has the correct default icon before a theme is loaded.
  const toolbarId = TOOLBAR_MAPPING[defaultArea];

  // Some platforms have dark toolbars by default, take it in account when picking the default icon.
  const hasDarkToolbar =
    toolbarId && document.getElementById(toolbarId).hasAttribute("brighttext");
  const expectedDefaultIcon = hasDarkToolbar
    ? DARK_THEME_ICON
    : LIGHT_THEME_ICON;

  if (Services.appinfo.nativeMenubar) {
    ok(
      !document.getElementById("toolbar-menubar").hasAttribute("brighttext"),
      "Shouldn't change menubar icon colors for native menubar"
    );
  }
  await testBrowserAction(extension, expectedDefaultIcon);

  const theme = ExtensionTestUtils.loadExtension({
    manifest: {
      theme: {
        colors: themeData,
      },
    },
  });

  await theme.startup();

  // Confirm that the correct icon is used when the theme is loaded.
  await testBrowserAction(extension, expectedIcon);

  // "dark", "light" or "unset" when the theme has no popup colors.
  if (expectedLwtPopupAttribute) {
    is(
      document.documentElement.getAttribute("lwt-popup") ?? "unset",
      expectedLwtPopupAttribute,
      "Expected lwt-popup attribute value"
    );
  }

  await theme.unload();

  // Confirm that the browser action has the correct default icon when the theme is unloaded.
  await testBrowserAction(extension, expectedDefaultIcon);

  await extension.unload();

  const { panel } = window.gUnifiedExtensions;
  if (panel.state != "closed") {
    const hidden = BrowserTestUtils.waitForPopupEvent(panel, "hidden");
    panel.hidePopup();
    await hidden;
  }
}

add_task(async function browseraction_theme_icons_light_theme() {
  await testStaticTheme({
    themeData: LIGHT_THEME_COLORS,
    expectedIcon: LIGHT_THEME_ICON,
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 19,
      },
    ],
    withDefaultIcon: true,
  });
  await testStaticTheme({
    themeData: LIGHT_THEME_COLORS,
    expectedIcon: LIGHT_THEME_ICON,
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 16,
      },
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 32,
      },
    ],
    withDefaultIcon: false,
  });
});

add_task(async function browseraction_theme_icons_dark_theme() {
  await testStaticTheme({
    themeData: DARK_THEME_COLORS,
    expectedIcon: DARK_THEME_ICON,
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 19,
      },
    ],
    withDefaultIcon: true,
  });
  await testStaticTheme({
    themeData: DARK_THEME_COLORS,
    expectedIcon: DARK_THEME_ICON,
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 16,
      },
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 32,
      },
    ],
    withDefaultIcon: false,
  });
});

add_task(async function browseraction_theme_icons_different_toolbars() {
  const themeData = {
    frame: "#000",
    tab_background_text: "#fff",
    toolbar: "#fff",
    bookmark_text: "#000",
  };
  await testStaticTheme({
    themeData,
    expectedIcon: LIGHT_THEME_ICON,
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 19,
      },
    ],
    withDefaultIcon: true,
  });
  await testStaticTheme({
    themeData,
    expectedIcon: LIGHT_THEME_ICON,
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 16,
      },
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 32,
      },
    ],
  });
  await testStaticTheme({
    themeData,
    expectedIcon: DARK_THEME_ICON,
    defaultArea: "tabstrip",
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 19,
      },
    ],
    withDefaultIcon: true,
  });
  await testStaticTheme({
    themeData,
    expectedIcon: DARK_THEME_ICON,
    defaultArea: "tabstrip",
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 16,
      },
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 32,
      },
    ],
  });
});

add_task(async function browseraction_theme_icons_overflow_panel() {
  const themeData = {
    popup: "#000",
    popup_text: "#fff",
  };
  await testStaticTheme({
    expectedIcon: LIGHT_THEME_ICON,
    expectedLwtPopupAttribute: "dark",
    themeData,
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 19,
      },
    ],
    withDefaultIcon: true,
  });
  await testStaticTheme({
    expectedIcon: LIGHT_THEME_ICON,
    expectedLwtPopupAttribute: "dark",
    themeData,
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 16,
      },
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 32,
      },
    ],
  });

  await testStaticTheme({
    expectedIcon: DARK_THEME_ICON,
    expectedLwtPopupAttribute: "dark",
    themeData,
    defaultArea: "menupanel",
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 19,
      },
    ],
    withDefaultIcon: true,
  });
  await testStaticTheme({
    expectedIcon: DARK_THEME_ICON,
    expectedLwtPopupAttribute: "dark",
    themeData,
    defaultArea: "menupanel",
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 16,
      },
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 32,
      },
    ],
  });
});

// Bug 2096267: themes without popup colors (e.g. the built-in Dark theme) get
// no lwt-popup attribute. The dark lwt-popup case is covered by
// browseraction_theme_icons_overflow_panel.
add_task(async function browseraction_theme_icons_menupanel_no_popup_colors() {
  await testStaticTheme({
    expectedIcon: DARK_THEME_ICON,
    expectedLwtPopupAttribute: "unset",
    themeData: DARK_THEME_COLORS,
    defaultArea: "menupanel",
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 16,
      },
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 32,
      },
    ],
  });
});

// A light lwt-popup must win over the dark scheme of the rest of the theme.
add_task(async function browseraction_theme_icons_menupanel_light_popup() {
  await testStaticTheme({
    expectedIcon: LIGHT_THEME_ICON,
    expectedLwtPopupAttribute: "light",
    themeData: {
      ...DARK_THEME_COLORS,
      popup: "#fff",
      popup_text: "#000",
    },
    defaultArea: "menupanel",
    themeIcons: [
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 16,
      },
      {
        dark: LIGHT_THEME_ICON,
        light: DARK_THEME_ICON,
        size: 32,
      },
    ],
  });
});

async function testDynamicTheme({ systemUsesDarkTheme }) {
  // Force a specific OS color scheme, because with no extension theme
  // installed the default theme follows it and would pick different
  // theme_icons depending on the system running the test (see Bug 2007944).
  await SpecialPowers.pushPrefEnv({
    set: [["ui.systemUsesDarkTheme", systemUsesDarkTheme ? 1 : 0]],
  });

  const expectedIcon = systemUsesDarkTheme ? DARK_THEME_ICON : LIGHT_THEME_ICON;

  const themeExtension = ExtensionTestUtils.loadExtension({
    manifest: {
      permissions: ["theme"],
    },
    background() {
      browser.test.onMessage.addListener((msg, colors) => {
        if (msg === "update-theme") {
          browser.theme.update({
            colors: colors,
          });
          browser.test.sendMessage("theme-updated");
        }
      });
    },
  });

  await themeExtension.startup();

  const extension = ExtensionTestUtils.loadExtension({
    manifest: {
      browser_action: {
        default_icon: DEFAULT_ICON,
        default_area: "navbar",
        theme_icons: [
          {
            dark: LIGHT_THEME_ICON,
            light: DARK_THEME_ICON,
            size: 16,
          },
          {
            dark: LIGHT_THEME_ICON,
            light: DARK_THEME_ICON,
            size: 32,
          },
        ],
      },
    },
  });

  await extension.startup();

  // Confirm that the browser action has the default icon before a theme is set.
  await testBrowserAction(extension, expectedIcon);

  // Update the theme to a light theme.
  themeExtension.sendMessage("update-theme", LIGHT_THEME_COLORS);
  await themeExtension.awaitMessage("theme-updated");

  // Confirm that the dark icon is used for the light theme.
  await testBrowserAction(extension, LIGHT_THEME_ICON);

  // Update the theme to a dark theme.
  themeExtension.sendMessage("update-theme", DARK_THEME_COLORS);
  await themeExtension.awaitMessage("theme-updated");

  // Confirm that the light icon is used for the dark theme.
  await testBrowserAction(extension, DARK_THEME_ICON);

  // Unload the theme.
  await themeExtension.unload();

  // Confirm that the icon matching the system color scheme is used when the
  // theme is unloaded.
  await testBrowserAction(extension, expectedIcon);

  await extension.unload();

  await SpecialPowers.popPrefEnv();
}

add_task(async function browseraction_theme_icons_dynamic_theme_light_system() {
  await testDynamicTheme({ systemUsesDarkTheme: false });
});

add_task(async function browseraction_theme_icons_dynamic_theme_dark_system() {
  await testDynamicTheme({ systemUsesDarkTheme: true });
});

add_task(async function browseraction_theme_icons_vertical_tabs_titlebar() {
  if (!CustomTitlebar.forWindow(window).systemSupported) {
    info("Custom titlebars are not supported");
    return;
  }

  const titlebarPref = "browser.tabs.inTitlebar";
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.verticalTabs", true],
      [titlebarPref, 1],
      // High contrast mode would drop the theme this test installs.
      ["ui.useAccessibilityTheme", 0],
    ],
  });

  const theme = ExtensionTestUtils.loadExtension({
    manifest: {
      theme: {
        colors: {
          frame: "#111111",
          tab_background_text: "#ffffff",
          toolbar: "#eeeeee",
          toolbar_text: "#000000",
        },
      },
    },
  });
  const extension = ExtensionTestUtils.loadExtension({
    files: {
      // Solid black square icon.
      [LIGHT_THEME_ICON]: imageBufferFromDataURI(
        "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAEElEQVR42mNgGAWjYBTAAAADEAAB1y2EYwAAAABJRU5ErkJggg=="
      ),
      // Solid white square icon.
      [DARK_THEME_ICON]: imageBufferFromDataURI(
        "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR42mP4TyJgGNUwqmH4agAAr639H23ooMoAAAAASUVORK5CYII="
      ),
    },
    manifest: {
      browser_action: {
        default_area: "navbar",
        theme_icons: [
          {
            dark: LIGHT_THEME_ICON,
            light: DARK_THEME_ICON,
            size: 16,
          },
        ],
      },
    },
  });

  await theme.startup();
  await extension.startup();
  const win = await window.BrowserWindowTracker.promiseOpenWindow();

  async function checkActionIcon(expectedIcon, description) {
    await promiseAnimationFrame(win);
    const button = getBrowserActionWidget(extension)
      .forWindow(win)
      .node.querySelector(".unified-extensions-item-action-button");
    Assert.equal(
      getRawListStyleImage(button),
      `url("moz-extension://${extension.uuid}/${expectedIcon}")`,
      description
    );
  }

  const navbar = win.document.getElementById(TOOLBAR_MAPPING.navbar);

  const widget = getBrowserActionWidget(extension).forWindow(win);
  ok(win.gBrowser.tabContainer.verticalMode, "Vertical tabs are enabled");
  ok(navbar.contains(widget.node), "The action is pinned to the navbar");
  ok(
    navbar.classList.contains("browser-titlebar"),
    "The navbar is part of the titlebar at startup"
  );
  await checkActionIcon(
    DARK_THEME_ICON,
    "The action uses its dark-theme icon at startup"
  );

  Services.prefs.setIntPref(titlebarPref, 0);
  await promiseAnimationFrame(win);
  ok(
    !navbar.classList.contains("browser-titlebar"),
    "The navbar leaves the titlebar when the custom titlebar is disabled"
  );
  Assert.equal(
    win.getComputedStyle(navbar).color,
    "rgb(0, 0, 0)",
    "The navbar uses dark text with the custom titlebar disabled"
  );
  await checkActionIcon(
    LIGHT_THEME_ICON,
    "The action uses its light-theme icon with the custom titlebar disabled"
  );

  Services.prefs.setIntPref(titlebarPref, 1);
  ok(
    navbar.classList.contains("browser-titlebar"),
    "The navbar returns to the titlebar when the custom titlebar is enabled"
  );
  await checkActionIcon(
    DARK_THEME_ICON,
    "The action uses its dark-theme icon after re-enabling the custom titlebar"
  );
  Assert.equal(
    win.getComputedStyle(navbar).color,
    "rgb(255, 255, 255)",
    "The navbar uses light text after re-enabling the custom titlebar"
  );

  await BrowserTestUtils.closeWindow(win);
  await extension.unload();
  await theme.unload();
  await SpecialPowers.popPrefEnv();
});
