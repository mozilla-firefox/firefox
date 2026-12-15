/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

ChromeUtils.defineESModuleGetters(this, {
  PlacesTestUtils: "resource://testing-common/PlacesTestUtils.sys.mjs",
  UrlbarTestUtils: "resource://testing-common/UrlbarTestUtils.sys.mjs",
});

const walker = {};
Services.scriptloader.loadSubScript(
  getRootDirectory(gTestPath) + "probe-prelude.js",
  walker
);
Services.scriptloader.loadSubScript(
  getRootDirectory(gTestPath) + "pair-walk.js",
  walker
);

/**
 * Each surface: `open(win)` and `close(win)` bring it up and take it down,
 * `walks` lists the subject selectors, states and surface selector handed to
 * pairWalk. `mayJudgeNothing` lists the configurations in which none of the
 * surface's foregrounds need to sit on a system color; in every other
 * configuration the test fails if the walk judges nothing there. `skip` leaves
 * the surface out along with its allowlist entries.
 */
const SURFACES = [
  {
    name: "toolbox",
    async open() {},
    async close() {},
    walks: [
      {
        selectors: ["#navigator-toolbox"],
        states: ["default"],
        surfaceSelector: ".tab-background, .urlbar-background",
      },
      {
        selectors: ["#nav-bar toolbarbutton.toolbarbutton-1:not([hidden])"],
        states: [":hover"],
      },
    ],
  },
  {
    name: "tabs",
    // On Linux, Nova paints the tabs with literal colors under prefers-contrast.
    mayJudgeNothing: ["prefers-contrast"],
    async open(win) {
      await BrowserTestUtils.openNewForegroundTab(
        win.gBrowser,
        "about:blank",
        false
      );
    },
    async close(win) {
      win.gBrowser.removeTab(win.gBrowser.selectedTab);
    },
    walks: [
      {
        selectors: ["#tabbrowser-arrowscrollbox > .tabbrowser-tab"],
        states: ["default", ":hover"],
        surfaceSelector: ".tab-background",
      },
    ],
  },
  {
    name: "app menu",
    async open(win) {
      let shown = BrowserTestUtils.waitForEvent(win.PanelUI.panel, "ViewShown");
      win.PanelUI.show();
      await shown;
    },
    async close(win) {
      let hidden = BrowserTestUtils.waitForEvent(
        win.PanelUI.panel,
        "popuphidden"
      );
      win.PanelUI.hide();
      await hidden;
    },
    walks: [
      { selectors: ["#appMenu-popup"], states: ["default"] },
      {
        selectors: ["#appMenu-mainView .subviewbutton:not([hidden])"],
        states: [":hover"],
      },
    ],
  },
  {
    name: "urlbar results",
    async open(win) {
      await UrlbarTestUtils.promiseAutocompleteResultPopup({
        window: win,
        value: "example",
      });
    },
    async close(win) {
      await UrlbarTestUtils.promisePopupClose(win, () => win.gURLBar.blur());
    },
    walks: [
      {
        selectors: ["#urlbar"],
        states: ["default"],
        surfaceSelector: ".urlbar-background, .urlbarView-background",
      },
      {
        selectors: [".urlbarView-row"],
        states: ["default", ":hover"],
        surfaceSelector: ".urlbarView-background",
      },
    ],
  },
  {
    name: "tab context menu",
    // macOS opens context menus as native menus, which no stylesheet paints.
    skip: AppConstants.platform == "macosx",
    async open(win) {
      let menu = win.document.getElementById("tabContextMenu");
      let shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
      EventUtils.synthesizeMouseAtCenter(
        win.gBrowser.selectedTab,
        { type: "contextmenu", button: 2 },
        win
      );
      await shown;
    },
    async close(win) {
      let menu = win.document.getElementById("tabContextMenu");
      let hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
      menu.hidePopup();
      await hidden;
    },
    walks: [{ selectors: ["#tabContextMenu"], states: ["default"] }],
  },
];

/**
 * Each configuration: `apply(task)` runs task under it and undoes it after.
 */
const CONFIGURATIONS = [
  {
    name: "prefers-contrast",
    collapse: {
      "ui.-moz-field": "ui.window",
      "ui.-moz-fieldtext": "ui.windowtext",
    },
    async apply(task) {
      window.browsingContext.prefersContrastOverride = "more";
      try {
        await task();
      } finally {
        window.browsingContext.prefersContrastOverride = "none";
      }
    },
  },
  {
    name: "forced-colors",
    skip: AppConstants.platform != "win",
    collapse: {
      "ui.-moz-field": "ui.buttonface",
      "ui.-moz-fieldtext": "ui.buttontext",
      "ui.buttonborder": "ui.buttontext",
    },
    // As in Windows high contrast mode: chrome reaches the requested state,
    // which applies its forced-colors rules without forcing colors.
    async apply(task) {
      await SpecialPowers.pushPrefEnv({
        set: [["ui.useAccessibilityTheme", 1]],
      });
      try {
        await task();
      } finally {
        await SpecialPowers.popPrefEnv();
      }
    },
  },
];

/**
 * Findings that are known and tracked, each citing a bug. An entry names the
 * configuration, surface, state, `element` and `prop`, and optionally `on`, the
 * element the finding was judged against, and a `platform`. `state` and `prop`
 * take a value or a list of them. `element` and `on` give a tag with any of
 * the element's id and classes, e.g. `image.close-icon`, so that an unrelated
 * class or id change does not stop the entry from matching. An entry that
 * matches nothing in a configuration the test runs fails, so that fixing a
 * bug also removes its entry.
 */
const ALLOWLIST = [
  {
    config: "prefers-contrast",
    surface: "tab context menu",
    state: "default",
    element: "label.menu-text",
    prop: "-webkit-text-fill-color",
    bug: 2102498,
  },
];

function parseElement(element) {
  let [tag, ...parts] = element.split(/(?=[#.])/);
  return {
    tag,
    id: parts.find(p => p.startsWith("#")),
    classes: parts.filter(p => p.startsWith(".")),
  };
}

function elementMatches(pattern, element) {
  let want = parseElement(pattern);
  let have = parseElement(element);
  return (
    want.tag == have.tag &&
    (!want.id || want.id == have.id) &&
    want.classes.every(c => have.classes.includes(c))
  );
}

function allowlisted(config, surface, state, finding) {
  return ALLOWLIST.find(
    a =>
      a.config == config &&
      a.surface == surface &&
      [a.state].flat().includes(state) &&
      (!a.platform || a.platform == AppConstants.platform) &&
      [a.prop].flat().includes(finding.prop) &&
      elementMatches(a.element, finding.element) &&
      (!a.on || elementMatches(a.on, finding.surface))
  );
}

/**
 * A palette with a distinct color for every system color the walk pairs, set
 * through LookAndFeel's color prefs so the findings do not depend on the
 * machine's OS theme. A configuration's `collapse` gives a pref the color of
 * another where real palettes share it: in a Windows high contrast theme
 * (`NativeGetColor` in `widget/windows/nsLookAndFeel.cpp`) and, for `Field`,
 * on every platform outside it.
 */
const PALETTE = {
  "ui.-moz-default-background-color": "#080808", // Canvas
  "ui.-moz-default-color": "#ffffff", // CanvasText
  "ui.window": "#080808", // Canvas in chrome
  "ui.windowtext": "#ffffff", // CanvasText in chrome
  "ui.-moz-hyperlinktext": "#ffff00", // LinkText
  "ui.-moz-visitedhyperlinktext": "#c080ff", // VisitedText
  "ui.-moz-activehyperlinktext": "#ff8000", // ActiveText
  "ui.graytext": "#a0a0a0", // GrayText
  "ui.-moz-field": "#101030", // Field
  "ui.-moz-fieldtext": "#e0ffe0", // FieldText
  "ui.buttonface": "#202020", // ButtonFace
  "ui.buttontext": "#f0f0ff", // ButtonText
  "ui.buttonborder": "#c0c0c0", // ButtonBorder
  "ui.selecteditem": "#00a0ff", // SelectedItem
  "ui.selecteditemtext": "#001020", // SelectedItemText
  "ui.highlight": "#40ff40", // Highlight
  "ui.highlighttext": "#002000", // HighlightText
  "ui.accentcolor": "#ff40c0", // AccentColor
  "ui.accentcolortext": "#200010", // AccentColorText
  "ui.mark": "#ffe000", // Mark
  "ui.marktext": "#302000", // MarkText
};

/**
 * The other system colors chrome paints with, set to the palette color of the
 * keyword they stand in for in a Windows high contrast theme, so the walk
 * judges them by that pair.
 */
const STAND_INS = {
  "ui.-moz-default-background-color": [
    "ui.menu",
    "ui.-moz-dialog",
    "ui.-moz-headerbar",
    "ui.-moz-headerbarinactive",
    "ui.-moz-sidebar",
    "ui.-moz-combobox",
    "ui.-moz_oddtreerow",
    "ui.infobackground",
    "ui.background",
    "ui.appworkspace",
    "ui.activecaption",
    "ui.inactivecaption",
    "ui.threedface",
    "ui.-moz-colheader",
  ],
  "ui.-moz-default-color": [
    "ui.menutext",
    "ui.-moz-dialogtext",
    "ui.-moz-headerbartext",
    "ui.-moz-headerbarinactivetext",
    "ui.-moz-sidebartext",
    "ui.-moz-comboboxtext",
    "ui.infotext",
    "ui.captiontext",
    "ui.inactivecaptiontext",
    "ui.-moz-colheadertext",
  ],
  "ui.selecteditem": ["ui.-moz_menuhover", "ui.-moz-cellhighlight"],
  "ui.selecteditemtext": [
    "ui.-moz_menuhovertext",
    "ui.-moz_menubarhovertext",
    "ui.-moz_cellhighlighttext",
  ],
  "ui.buttonface": ["ui.-moz-buttonhoverface", "ui.-moz-buttonactiveface"],
  "ui.buttontext": ["ui.-moz_buttonhovertext", "ui.-moz-buttonactivetext"],
  "ui.buttonborder": [
    "ui.-moz-sidebarborder",
    "ui.-moz_buttonhoverborder",
    "ui.-moz-buttonactiveborder",
  ],
};

function palettePrefs(collapse = {}) {
  let palette = { ...PALETTE };
  for (let [pref, from] of Object.entries(collapse)) {
    palette[pref] = PALETTE[from];
  }
  return [
    // The palette is dark, and an OS contrast theme pairs a dark palette with a dark color scheme.
    ["ui.systemUsesDarkTheme", 1],
    ...Object.entries(palette),
    ...Object.entries(STAND_INS).flatMap(([from, prefs]) =>
      prefs.map(pref => [pref, palette[from]])
    ),
  ];
}

add_setup(async function () {
  UrlbarTestUtils.init(this);
  await PlacesTestUtils.addVisits([
    "https://example.com/",
    "https://example.org/",
  ]);
  registerCleanupFunction(() => PlacesUtils.history.clear());
});

add_task(async function test_system_color_pairs() {
  for (let config of CONFIGURATIONS) {
    if (config.skip) {
      info(`Skipping ${config.name} on ${AppConstants.platform}`);
      continue;
    }
    await SpecialPowers.pushPrefEnv({ set: palettePrefs(config.collapse) });
    await config.apply(async () => {
      let totals = { checked: 0, findings: 0 };
      let used = new Set();
      let regimeLogged = false;
      for (let surface of SURFACES) {
        if (surface.skip) {
          info(`Skipping ${surface.name} on ${AppConstants.platform}`);
          continue;
        }
        await surface.open(window);
        let checked = 0;
        try {
          await walker.frames(window);
          for (let { selectors, states, surfaceSelector } of surface.walks) {
            let options = {
              selectors,
              states,
              surfaceSelector: surfaceSelector ?? null,
            };
            let result = await walker.pairWalk(window, options);
            if (!regimeLogged) {
              regimeLogged = true;
              info(`${config.name} regime: ${JSON.stringify(result.regime)}`);
            }
            ok(
              !result.error,
              `${config.name}, ${surface.name}, ${selectors}: ${result.error ?? "no error"}`
            );
            for (let entry of result.subjects) {
              ok(
                !entry.error,
                `${config.name}, ${surface.name}, ${entry.subject} ${entry.state}: ${entry.error ?? "no error"}`
              );
              checked += entry.checked;
              for (let finding of entry.findings) {
                totals.findings++;
                let msg = `${config.name}, ${surface.name}, ${entry.state}: ${finding.element} ${finding.prop} ${finding.value} on ${finding.surface} [${finding.surfaceKeywords}]${finding.problem ? `: ${finding.problem}` : ""}${finding.surfaceValue ? ` (${finding.equals} on ${finding.surfaceValue})` : ""}`;
                let allowed = allowlisted(
                  config.name,
                  surface.name,
                  entry.state,
                  finding
                );
                if (allowed) {
                  used.add(allowed);
                  info(`Allowlisted (bug ${allowed.bug}): ${msg}`);
                } else {
                  ok(false, msg);
                }
              }
            }
          }
        } finally {
          await surface.close(window);
        }
        info(`${config.name}, ${surface.name}: checked ${checked}`);
        if (!surface.mayJudgeNothing?.includes(config.name)) {
          Assert.greater(
            checked,
            0,
            `${config.name}, ${surface.name}: a foreground sits on a system color`
          );
        }
        totals.checked += checked;
      }
      info(
        `${config.name} totals: checked ${totals.checked}, findings ${totals.findings}`
      );
      Assert.greater(
        totals.checked,
        0,
        `${config.name}: pairWalk judged something`
      );
      for (let a of ALLOWLIST) {
        if (
          a.config == config.name &&
          (!a.platform || a.platform == AppConstants.platform) &&
          !SURFACES.find(s => s.name == a.surface).skip
        ) {
          ok(
            used.has(a),
            `${config.name}: the allowlist entry for bug ${a.bug} (${a.surface}, ${a.element} ${a.prop}) matched a finding`
          );
        }
      }
    });
    await SpecialPowers.popPrefEnv();
  }
});
