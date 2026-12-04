/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * WIDGET_REGISTRY — single source of truth for all New Tab widgets.
 *
 * WHY THIS EXISTS
 * Previously, every widget was hardcoded in three places: the render loop in
 * Widgets.jsx, the hideAllWidgets handler, and the toggleMaximize handler.
 * Adding or removing a widget required edits in all three spots and was easy
 * to get out of sync. This registry replaces those hardcoded lists so that
 * Widgets.jsx, WidgetsSidebar.jsx, and any future consumers share one
 * authoritative definition.
 *
 * HOW IT WORKS
 * Each entry describes one widget's static metadata:
 *
 *   id                — unique string key used in prefs and the order pref
 *   telemetryName     — the name sent in Glean events (snake_case; may differ from id).
 *                       An entry with an extensionID sends the widget id from its extension.
 *   customizeL10nId   — Fluent id of the toggle label in the New Tab customize panel
 *   customizeEventSource — source sent with the PREF_CHANGED event when the customize panel toggle flips
 *   order             — default render position (0-indexed); used when widgets.order is empty
 *   enabledPref       — the user-facing pref that toggles this widget on/off
 *   sizePref          — the pref that stores the user's chosen size (empty string = not set)
 *   defaultSize       — size to use when sizePref is empty and no trainhop suggestion exists
 *   validSizes        — the sizes this widget supports (drives size picker options)
 *   hasSidebar        — when true, the widget renders in the sidebar instead of the
 *                       widget row when its effective size equals "small". Size alone is not
 *                       sufficient — this flag must be set explicitly so that future
 *                       widgets that support "small" but stay in the row are not
 *                       accidentally moved to the sidebar. The sidebar holds one
 *                       widget: see resolveSidebarWidget.
 *   systemEnabledPref — system/operator pref that gates this widget independent of the user pref
 *   trainhopEnabledKey — key in trainhopConfig.widgets.* for the enabled override
 *   trainhopSizeKey    — key in trainhopConfig.widgets.* for the size default suggestion
 *                        (only applies when the user has not explicitly set sizePref)
 *   trainhopSidebarKey — key in trainhopConfig.widgets.* for the hasSidebar override;
 *                        null means the sidebar placement is not overridable via trainhop
 *   requiresHistory    — when true, the widget is hidden entirely on profiles that
 *                        record no history (see isWidgetDataUnavailable)
 *
 * SIZE PRIORITY
 * sizePref defaults to "" (empty string) in PREFS_CONFIG. An empty value
 * means the user has not explicitly chosen a size; resolveWidgetSize() falls
 * through to a trainhop suggestion and then to widget.defaultSize. Once the
 * user resizes a widget via the UI the pref is written with a real value and
 * trainhop can no longer override it. resolveWidgetSize() applies these in order:
 *   1. User-set pref (sizePref is non-empty) — always wins
 *   2. trainhopConfig suggestion (trainhopSizeKey) — acts as default, not override
 *   3. widget.defaultSize — final fallback
 *
 * Note: widgets.weather.size uses getValue: getWeatherWidgetSize in
 * ActivityStream.sys.mjs rather than value: "" because it has a Nova migration
 * path that infers the correct initial size from the user's previous weather
 * configuration. After migration the stored value is non-empty and the sentinel
 * logic above applies normally.
 *
 * ADDING A NEW WIDGET
 * 1. Add a new entry to WIDGET_REGISTRY below with the next `order` integer.
 *    Set telemetryName to the snake_case Glean name for this widget.
 * 2. Export its pref key constants from this file.
 * 3. Register both prefs (enabled + size) in lib/ActivityStream.sys.mjs.
 * 4. Add the component to WIDGET_ROW_COMPONENTS in WidgetsComponentRegistry.jsx.
 * 5. If it has a sidebar variant, set hasSidebar: true and add its component
 *    to WIDGET_SIDEBAR_COMPONENTS in WidgetsComponentRegistry.jsx.
 * 6. Add its Customize panel label to
 *    browser/locales/en-US/browser/newtab/newtab.ftl as an attribute-only
 *    message (.label = ...), alongside the other newtab-custom-widget-*-toggle
 *    strings, then set customizeL10nId.
 *
 *    Set customizeEventSource to WIDGET_ plus telemetryName in upper case
 *    (WIDGET_PICTURE_OF_THE_DAY). It ships as the PREF_CHANGED telemetry
 *    source, so pick it once. Weather (WEATHER) and the timer (WIDGET_TIMER)
 *    predate this rule.
 *
 *    The customize panel toggle is generated from the entry, so
 *    WidgetsManagementPanel.jsx needs no edit.
 *
 * RETIRING A WIDGET
 * Set retired: true on its entry. Turn its feed off separately in
 * lib/ActivityStream.sys.mjs — feeds read their own prefs, not the registry.
 * Keep the entry until the code goes: code that looks a widget up in
 * WIDGET_REGISTRY throws if the entry is missing.
 *
 * ADDING A NEW PER-WIDGET DIMENSION (e.g. "scale")
 * 1. Add scalePref and trainhopScaleKey fields to each registry entry.
 * 2. Export a resolveWidgetScale(widget, prefs) helper following the same
 *    user-pref-wins pattern as resolveWidgetSize().
 * 3. Update components to call the helper instead of reading the pref directly.
 *
 * DEVTOOLS ADMIN INTEGRATION
 * The New Tab admin devtools panel (DiscoveryStreamAdmin.jsx, shown when
 * browser.newtabpage.activity-stream.asrouter.devtoolsEnabled is true) drives a
 * "Widgets" section directly off this registry: it maps WIDGET_REGISTRY to render
 * one system-enable toggle per widget (from systemEnabledPref), plus "Enable all"
 * / "Disable all" and reset controls. Any widget added here appears there
 * automatically -- no devtools edit needed.
 *
 * To expose an extra pref-gated widget feature in that panel (e.g. an internal
 * feature that defaults off but QA/devs want to flip, such as
 * widgets.privacy.showVpnMessages), add an entry to the hand-maintained
 * WIDGET_EXTRA_FEATURES map in DiscoveryStreamAdmin.jsx keyed by widget id:
 *   privacy: [{ pref: "widgets.privacy.showVpnMessages", label: "VPN messages" }]
 * Each entry becomes a boolean toggle nested under that widget's row. This map is
 * intentionally kept in the devtools component, not the registry, so shipping code
 * carries no dependency on dev-only feature lists.
 *
 * The widgets.order pref (CSV of widget IDs) persists user-defined order.
 * Written on reorder, and by ExtensionWidgetsFeed when an extension widget is
 * added or uninstalled. Disabling a widget leaves its ID in the pref. See
 * resolveWidgetOrder().
 */

import { actionCreators as ac, actionTypes as at } from "./Actions.mjs";
// @experiment(remove-conditional) { bug 2078816 }
// Keep for spaces-thematic-v1.
import { selectFirstSlotWidgetIds } from "./PageLayoutVariants.mjs";

export const PREF_WIDGETS_LISTS_ENABLED = "widgets.lists.enabled";
export const PREF_WIDGETS_TIMER_ENABLED = "widgets.focusTimer.enabled";
export const PREF_WIDGETS_WEATHER_ENABLED = "widgets.weather.enabled";
export const PREF_LISTS_SIZE = "widgets.lists.size";
export const PREF_FOCUS_TIMER_SIZE = "widgets.focusTimer.size";
export const PREF_WEATHER_SIZE = "widgets.weather.size";
export const PREF_WIDGETS_ORDER = "widgets.order";
export const PREF_WIDGETS_GENERATED_ENABLED = "widgets.generated.enabled";
// The widgets pinned to Home where a thematic spaces config names a
// widgetLibrary, as a JSON array of ids.
export const PREF_HOME_WIDGETS = "widgets.home";
export const PREF_WIDGETS_SYSTEM_LISTS_ENABLED = "widgets.system.lists.enabled";
export const PREF_WIDGETS_SYSTEM_TIMER_ENABLED =
  "widgets.system.focusTimer.enabled";
export const PREF_WIDGETS_SYSTEM_WEATHER_ENABLED =
  "widgets.system.weather.enabled";
export const PREF_WIDGETS_CLOCKS_ENABLED = "widgets.clocks.enabled";
export const PREF_CLOCKS_SIZE = "widgets.clocks.size";
export const PREF_WIDGETS_SYSTEM_CLOCKS_ENABLED =
  "widgets.system.clocks.enabled";
export const PREF_WIDGETS_PRIVACY_ENABLED = "widgets.privacy.enabled";
export const PREF_PRIVACY_SIZE = "widgets.privacy.size";
export const PREF_WIDGETS_SYSTEM_PRIVACY_ENABLED =
  "widgets.system.privacy.enabled";
export const PREF_PRIVACY_MAX_COUNT = "widgets.privacy.maxCount";
export const PREF_PRIVACY_MAX_DISPLAY_COUNT = "widgets.privacy.maxDisplayCount";
export const PREF_PRIVACY_BLANK_CHANCE = "widgets.privacy.blankChance";
export const PREF_PRIVACY_SHOW_VPN_MESSAGES = "widgets.privacy.showVpnMessages";
export const PREF_PRIVACY_FORCE_MESSAGE_ID = "widgets.privacy.forceMessageId";
export const PREF_PRIVACY_MESSAGE_STATE = "widgets.privacy.messageState";
export const PREF_PRIVACY_CELEBRATION_THRESHOLD =
  "widgets.privacy.celebrationThreshold";
export const PREF_PRIVACY_CELEBRATION_STATE =
  "widgets.privacy.celebrationState";
export const PREF_PRIVACY_FORCE_CELEBRATION =
  "widgets.privacy.forceCelebration";
export const PREF_WIDGETS_CROSSWORD_ENABLED = "widgets.crossword.enabled";
export const PREF_CROSSWORD_SIZE = "widgets.crossword.size";
export const PREF_WIDGETS_SYSTEM_CROSSWORD_ENABLED =
  "widgets.system.crossword.enabled";
export const PREF_FRAMED_WIDGETS_ALLOWED_HOST_SUFFIXES =
  "widgets.framed.allowedHostSuffixes";
export const PREF_WIDGETS_PICTURE_OF_THE_DAY_ENABLED =
  "widgets.pictureOfTheDay.enabled";
export const PREF_PICTURE_OF_THE_DAY_SIZE = "widgets.pictureOfTheDay.size";
export const PREF_WIDGETS_SYSTEM_PICTURE_OF_THE_DAY_ENABLED =
  "widgets.system.pictureOfTheDay.enabled";
export const PREF_WIDGETS_RECENT_SEARCHES_ENABLED =
  "widgets.recentSearches.enabled";
export const PREF_RECENT_SEARCHES_SIZE = "widgets.recentSearches.size";
export const PREF_WIDGETS_SYSTEM_RECENT_SEARCHES_ENABLED =
  "widgets.system.recentSearches.enabled";
export const PREF_WIDGETS_HOROSCOPES_ENABLED = "widgets.horoscopes.enabled";
export const PREF_HOROSCOPES_SIZE = "widgets.horoscopes.size";
export const PREF_WIDGETS_SYSTEM_HOROSCOPES_ENABLED =
  "widgets.system.horoscopes.enabled";
export const PREF_WIDGETS_TRAVEL_ENABLED = "widgets.travel.enabled";
export const PREF_TRAVEL_SIZE = "widgets.travel.size";
export const PREF_WIDGETS_SYSTEM_TRAVEL_ENABLED =
  "widgets.system.travel.enabled";
export const PREF_WIDGETS_SOLITAIRE_ENABLED = "widgets.solitaire.enabled";
export const PREF_SOLITAIRE_SIZE = "widgets.solitaire.size";
export const PREF_WIDGETS_SYSTEM_SOLITAIRE_ENABLED =
  "widgets.system.solitaire.enabled";
export const PREF_WIDGETS_WREXHAMAFC_ENABLED = "widgets.wrexhamAFC.enabled";
export const PREF_WREXHAMAFC_SIZE = "widgets.wrexhamAFC.size";
export const PREF_WIDGETS_SYSTEM_WREXHAMAFC_ENABLED =
  "widgets.system.wrexhamAFC.enabled";
export const PREF_WREXHAMAFC_VIEW = "widgets.wrexhamAFC.view";

/**
 * An item in the menu of a FramedWidgetCard.
 *
 * @typedef {object} WidgetMenuItem
 * @property {"choice"|"action"} type - A "choice" is a submenu of checkable options whose value is stored in a pref and passed to the widget's document as an `id=value` parameter in its URL fragment. An "action" runs one of the host actions FramedWidgetCard supports.
 * @property {string} id - Names the item in telemetry and, for a choice, its URL fragment parameter.
 * @property {string} l10nId - Fluent id of the item's label.
 * @property {string} [pref] - For a choice, the pref storing the chosen value. It must be registered in PREFS_CONFIG in lib/ActivityStream.sys.mjs, or changes to it never reach the card. Until it holds one of the options, the first option is chosen.
 * @property {{value: string, l10nId: string, size?: string}[]} [options] - For a choice, its options. While an option with a size is chosen, the widget is drawn at least that size where the layout allows it (see resolveWidgetDisplaySize), and choosing a smaller size switches the choice to its first option that fits that size: one without a size, or no larger than it.
 * @property {"show-customize"} [action] - For an action, the host action it runs.
 */

/**
 * @typedef {object} WidgetRegistryEntry
 * @property {string} id - Unique key used in prefs and the order pref.
 * @property {string} [telemetryName] - Snake_case name sent in Glean events. May differ from id (e.g. "focus_timer" for id "focusTimer"). Required unless the entry has an extensionID, which sends the widget id from its extension.
 * @property {string} [customizeL10nId] - Fluent id of the widget's customize panel toggle label. The message carries a .label attribute. Required unless the entry is retired or has an extensionID.
 * @property {string} [customizeEventSource] - Source sent with the PREF_CHANGED user event when the widget's customize panel toggle flips. Required unless the entry is retired.
 * @property {number} order - Default render position (0-indexed).
 * @property {string} enabledPref - User-facing pref that toggles this widget on/off.
 * @property {string} sizePref - Pref that stores the user's chosen size ("" = not yet set).
 * @property {string} defaultSize - Fallback size when sizePref is empty and no trainhop suggestion exists.
 * @property {string[]} [validSizes] - Sizes this widget supports. Required unless the entry has an extensionID.
 * @property {boolean} hasSidebar - When true, the widget moves to the sidebar at size "small".
 * @property {string} systemEnabledPref - Operator pref that gates the widget independently of the user pref.
 * @property {string} trainhopEnabledKey - Key in trainhopConfig.widgets.* for the enabled override. For Weather it is also the id of its about:preferences system-pref setting.
 * @property {string|null} trainhopSizeKey - Key in trainhopConfig.widgets.* for the size default suggestion.
 * @property {string|null} trainhopSidebarKey - Key in trainhopConfig.widgets.* for the hasSidebar override.
 * @property {string} widgetsSettingsVisibleKey - Key in trainhopConfig.widgetsSettings.* that additively reveals this widget's toggle in the Customize menu, and Weather's standalone row in about:preferences#home (does not enable the widget).
 * @property {string} widgetsSettingsEnabledKey - Key in trainhopConfig.widgetsSettings.* that overrides this widget's default enabled value (written to the pref default branch; an explicit user toggle still wins).
 * @property {boolean} [requiresHistory] - When true, the widget is hidden entirely on profiles that record no history. See isWidgetDataUnavailable.
 * @property {boolean} [retired] - When true the widget never renders and gets no settings or devtools toggle, whatever its prefs and trainhopConfig say.
 * @property {boolean} [skipNightlyDefault] - When true, the widget opts out of being on everywhere in Nightly. See skipsNightlyDefault in lib/ActivityStream.sys.mjs.
 * @property {string|null} [trainhopNamespace] - When set, the widget ships its whole config in one dedicated object at trainhopConfig.<namespace>. Its `enabled` overrides the default value of enabledPref on the default branch (user toggle still wins, like widgetsSettings.*Enabled); `visible` reveals the widget (isWidgetAddable) without writing a pref; `size` is read by resolveWidgetSize. All widgets define this today.
 * @property {string} [src] - URL of the widget's document; a trainhop namespace `iframeSrcOverride` overrides it.
 * @property {boolean} [framed] - When true, the widget's document URL comes from its entry in the Merino framed widgets manifest, which FramedWidgetsFeed stores in the FramedWidgets state under its id; the widget is hidden while it has no enabled entry (see resolveWidgetFrame). A trainhop namespace `iframeSrcOverride` still overrides it, but only when isAllowedFrameUrl accepts it and the widget isn't marked unavailable in the FramedWidgets state. The frame-src CSP in render-activity-stream-html.js must allow the host too.
 * @property {string[]} [frameVariants] - For a framed widget, the variants its document may send with widget_ready. One of them is recorded as widget_variant; any other is dropped (see resolveFrameVariant).
 * @property {{[key: string]: string[]}} [frameUserEvents] - For a framed widget, the user_actions its document may record with a telemetry user_event, each with the action_values it may send ([] for none). Any other is dropped (see isRecordedFrameUserEvent), so text the user types in the frame can't reach telemetry. The exception is link_open: any link_id it doesn't list is normalized instead of dropped (see normalizeLinkId). Listed ids skip the length and digit rules, so list only ids reviewed as safe.
 * @property {string} [extensionID] - ID of the extension that provides the widget. WidgetManager stores its enabled state and size. Its enabledPref and sizePref must match the extension's pref_branch.
 * @property {string} [icon] - URL of a 16px image drawn before the widget's name in its MozWidgetCard header.
 * @property {"FramedWidgetCard"} [card] - The name of the card component that draws an entry without its own row component: FramedWidgetCard, for a document a hosted page provides. A web page can report its own state only through FramedWidgetCard. Without it, MozWidgetCard draws the entry.
 * @property {WidgetMenuItem[]} [menu] - Items drawn above the shared items in the widget's card menu. Only FramedWidgetCard reads it, so it needs `card: "FramedWidgetCard"`.
 * @property {string} [l10nId] - Fluent id of the widget's name. The message carries .title, .label and .menu-label attributes.
 * @property {string} [errorL10nId] - Fluent id of the message shown when the widget fails to load. Falls back to the generic message in WidgetError.
 */

// Backgrounds the travel frame shows, sent as widget_ready's variant and as
// search_open's action_value.
const TRAVEL_BACKGROUNDS = [
  "alpine_lake",
  "autumn_garden",
  "beach",
  "coastal_road",
  "desert",
  "italian_coast",
  "lagoon",
  "sunset_village",
];
const TRAVEL_SEARCH_TABS = ["hotels", "flights", "cars"];

// `user_action` values shared across widgets. Actions only one widget records
// stay in that widget's own USER_ACTION_TYPES.
export const WIDGET_USER_ACTIONS = {
  CHANGE_SIZE: "change_size",
  LEARN_MORE: "learn_more",
};

// `source` values shared across widgets. Sources only one widget records stay
// in that widget.
export const WIDGET_SOURCES = {
  CONTEXT_MENU: "context_menu",
  IFRAME: "iframe",
  WIDGET: "widget",
};

// If you add a widget market pref to firefox.js that older hosts don't have,
// also add it to MARKET_PREF_FALLBACKS in ActivityStream.sys.mjs as a
// @backward-compat stub, or train-hops to those hosts will ignore it.
/** @type {WidgetRegistryEntry[]} */
export const WIDGET_REGISTRY = [
  {
    id: "pictureOfTheDay",
    telemetryName: "picture_of_the_day",
    customizeL10nId: "newtab-custom-widget-picture-toggle",
    customizeEventSource: "WIDGET_PICTURE_OF_THE_DAY",
    order: 0,
    enabledPref: PREF_WIDGETS_PICTURE_OF_THE_DAY_ENABLED,
    sizePref: PREF_PICTURE_OF_THE_DAY_SIZE,
    defaultSize: "medium",
    validSizes: ["medium", "large"],
    hasSidebar: false,
    systemEnabledPref: PREF_WIDGETS_SYSTEM_PICTURE_OF_THE_DAY_ENABLED,
    trainhopEnabledKey: "pictureOfTheDayEnabled",
    trainhopSizeKey: "pictureOfTheDaySize",
    trainhopSidebarKey: null,
    widgetsSettingsVisibleKey: "pictureOfTheDayVisible",
    widgetsSettingsEnabledKey: "pictureOfTheDayEnabled",
    trainhopNamespace: "widgetPictureOfTheDay",
  },
  {
    id: "clocks",
    telemetryName: "clocks",
    customizeL10nId: "newtab-custom-widget-clock-toggle",
    customizeEventSource: "WIDGET_CLOCKS",
    order: 1,
    enabledPref: PREF_WIDGETS_CLOCKS_ENABLED,
    sizePref: PREF_CLOCKS_SIZE,
    defaultSize: "medium",
    validSizes: ["small", "medium", "large"],
    hasSidebar: false,
    systemEnabledPref: PREF_WIDGETS_SYSTEM_CLOCKS_ENABLED,
    trainhopEnabledKey: "clocksEnabled",
    trainhopSizeKey: "clocksSize",
    trainhopSidebarKey: null,
    widgetsSettingsVisibleKey: "clocksVisible",
    widgetsSettingsEnabledKey: "clocksEnabled",
    trainhopNamespace: "widgetClocks",
  },
  {
    id: "lists",
    telemetryName: "lists",
    customizeL10nId: "newtab-custom-widget-lists-toggle",
    customizeEventSource: "WIDGET_LISTS",
    order: 2,
    enabledPref: PREF_WIDGETS_LISTS_ENABLED,
    sizePref: PREF_LISTS_SIZE,
    defaultSize: "medium",
    validSizes: ["small", "medium", "large"],
    hasSidebar: false,
    systemEnabledPref: PREF_WIDGETS_SYSTEM_LISTS_ENABLED,
    trainhopEnabledKey: "listsEnabled",
    trainhopSizeKey: "listsSize",
    trainhopSidebarKey: null,
    widgetsSettingsVisibleKey: "listsVisible",
    widgetsSettingsEnabledKey: "listsEnabled",
    trainhopNamespace: "widgetLists",
  },
  {
    id: "focusTimer",
    telemetryName: "focus_timer",
    customizeL10nId: "newtab-custom-widget-timer-toggle",
    customizeEventSource: "WIDGET_TIMER",
    order: 3,
    enabledPref: PREF_WIDGETS_TIMER_ENABLED,
    sizePref: PREF_FOCUS_TIMER_SIZE,
    defaultSize: "medium",
    validSizes: ["small", "medium", "large"],
    hasSidebar: false,
    systemEnabledPref: PREF_WIDGETS_SYSTEM_TIMER_ENABLED,
    trainhopEnabledKey: "timerEnabled",
    trainhopSizeKey: "timerSize",
    trainhopSidebarKey: null,
    widgetsSettingsVisibleKey: "focusTimerVisible",
    widgetsSettingsEnabledKey: "focusTimerEnabled",
    trainhopNamespace: "widgetFocusTimer",
  },
  {
    id: "weather",
    telemetryName: "weather",
    customizeL10nId: "newtab-custom-widget-weather-toggle",
    customizeEventSource: "WEATHER",
    order: 4,
    enabledPref: PREF_WIDGETS_WEATHER_ENABLED,
    sizePref: PREF_WEATHER_SIZE,
    defaultSize: "small",
    validSizes: ["small", "medium", "large"],
    hasSidebar: true,
    systemEnabledPref: PREF_WIDGETS_SYSTEM_WEATHER_ENABLED,
    trainhopEnabledKey: "weatherEnabled",
    trainhopSizeKey: "weatherSize",
    trainhopSidebarKey: "weatherSidebar",
    widgetsSettingsVisibleKey: "weatherVisible",
    widgetsSettingsEnabledKey: "weatherEnabled",
    trainhopNamespace: "widgetWeather",
  },
  {
    id: "privacy",
    telemetryName: "privacy",
    customizeL10nId: "newtab-custom-widget-privacy-toggle",
    customizeEventSource: "WIDGET_PRIVACY",
    order: 5,
    enabledPref: PREF_WIDGETS_PRIVACY_ENABLED,
    sizePref: PREF_PRIVACY_SIZE,
    defaultSize: "medium",
    // Small is reached only through the trainhop sidebar config; the widget's
    // size menu only displays medium and large.
    validSizes: ["small", "medium", "large"],
    hasSidebar: false,
    systemEnabledPref: PREF_WIDGETS_SYSTEM_PRIVACY_ENABLED,
    trainhopEnabledKey: "privacyEnabled",
    trainhopSizeKey: "privacySize",
    trainhopSidebarKey: "privacySidebar",
    widgetsSettingsVisibleKey: "privacyVisible",
    widgetsSettingsEnabledKey: "privacyEnabled",
    trainhopNamespace: "widgetPrivacy",
    requiresHistory: true,
  },
  {
    id: "crossword",
    telemetryName: "crossword",
    customizeL10nId: "newtab-custom-widget-crossword-toggle",
    customizeEventSource: "WIDGET_CROSSWORD",
    order: 6,
    enabledPref: PREF_WIDGETS_CROSSWORD_ENABLED,
    sizePref: PREF_CROSSWORD_SIZE,
    defaultSize: "medium",
    validSizes: ["medium", "large"],
    hasSidebar: false,
    systemEnabledPref: PREF_WIDGETS_SYSTEM_CROSSWORD_ENABLED,
    trainhopEnabledKey: "crosswordEnabled",
    trainhopSizeKey: "crosswordSize",
    trainhopSidebarKey: null,
    widgetsSettingsVisibleKey: "crosswordVisible",
    widgetsSettingsEnabledKey: "crosswordEnabled",
    trainhopNamespace: "widgetCrossword",
    framed: true,
  },
  {
    id: "recentSearches",
    telemetryName: "recent_searches",
    customizeL10nId: "newtab-custom-widget-search-toggle",
    customizeEventSource: "WIDGET_RECENT_SEARCHES",
    order: 8,
    enabledPref: PREF_WIDGETS_RECENT_SEARCHES_ENABLED,
    sizePref: PREF_RECENT_SEARCHES_SIZE,
    defaultSize: "medium",
    validSizes: ["medium", "large"],
    hasSidebar: false,
    systemEnabledPref: PREF_WIDGETS_SYSTEM_RECENT_SEARCHES_ENABLED,
    trainhopEnabledKey: "recentSearchesEnabled",
    trainhopSizeKey: "recentSearchesSize",
    trainhopSidebarKey: null,
    widgetsSettingsVisibleKey: "recentSearchesVisible",
    widgetsSettingsEnabledKey: "recentSearchesEnabled",
    trainhopNamespace: "widgetRecentSearches",
  },
  {
    id: "horoscopes",
    telemetryName: "horoscopes",
    customizeL10nId: "newtab-custom-widget-horoscopes-toggle",
    customizeEventSource: "WIDGET_HOROSCOPES",
    order: 9,
    enabledPref: PREF_WIDGETS_HOROSCOPES_ENABLED,
    sizePref: PREF_HOROSCOPES_SIZE,
    defaultSize: "medium",
    validSizes: ["medium", "large"],
    hasSidebar: false,
    systemEnabledPref: PREF_WIDGETS_SYSTEM_HOROSCOPES_ENABLED,
    trainhopEnabledKey: "horoscopesEnabled",
    trainhopSizeKey: "horoscopesSize",
    trainhopSidebarKey: null,
    widgetsSettingsVisibleKey: "horoscopesVisible",
    widgetsSettingsEnabledKey: "horoscopesEnabled",
    trainhopNamespace: "widgetHoroscopes",
    framed: true,
    frameVariants: ["custom_sign", "default_sign"],
    // action_value never carries the sign itself.
    frameUserEvents: {
      sign_select: [],
      range_change: ["day", "week", "month"],
      link_open: ["read_more", "yahoo_life"],
    },
  },
  {
    id: "travel",
    telemetryName: "travel",
    customizeL10nId: "newtab-custom-widget-travel-toggle",
    customizeEventSource: "WIDGET_TRAVEL",
    order: 10,
    enabledPref: PREF_WIDGETS_TRAVEL_ENABLED,
    sizePref: PREF_TRAVEL_SIZE,
    defaultSize: "medium",
    validSizes: ["medium", "large"],
    hasSidebar: false,
    systemEnabledPref: PREF_WIDGETS_SYSTEM_TRAVEL_ENABLED,
    trainhopEnabledKey: "travelEnabled",
    trainhopSizeKey: "travelSize",
    trainhopSidebarKey: null,
    widgetsSettingsVisibleKey: "travelVisible",
    widgetsSettingsEnabledKey: "travelEnabled",
    trainhopNamespace: "widgetTravel",
    framed: true,
    frameVariants: TRAVEL_BACKGROUNDS,
    frameUserEvents: {
      search_open: TRAVEL_BACKGROUNDS,
      tab_change: TRAVEL_SEARCH_TABS,
      trip_type_change: ["roundtrip", "oneway"],
      route_swap: [],
      search_submit: TRAVEL_SEARCH_TABS,
    },
  },
  {
    id: "solitaire",
    telemetryName: "solitaire",
    customizeL10nId: "newtab-custom-widget-solitaire-toggle",
    customizeEventSource: "WIDGET_SOLITAIRE",
    order: 11,
    enabledPref: PREF_WIDGETS_SOLITAIRE_ENABLED,
    sizePref: PREF_SOLITAIRE_SIZE,
    defaultSize: "medium",
    validSizes: ["medium", "large"],
    hasSidebar: false,
    systemEnabledPref: PREF_WIDGETS_SYSTEM_SOLITAIRE_ENABLED,
    trainhopEnabledKey: "solitaireEnabled",
    trainhopSizeKey: "solitaireSize",
    trainhopSidebarKey: null,
    widgetsSettingsVisibleKey: "solitaireVisible",
    widgetsSettingsEnabledKey: "solitaireEnabled",
    trainhopNamespace: "widgetSolitaire",
    framed: true,
    frameVariants: ["game_in_progress", "no_game"],
    frameUserEvents: {
      game_start: ["new", "resumed"],
      game_undo: [],
      game_hint: [],
      settings_click: [],
      cardback_change: [],
      wallpaper_change: [],
      game_close: [],
      game_complete: [],
      link_open: ["yahoo_games", "more_games", "continue_playing"],
    },
  },
  {
    id: "wrexhamAFC",
    telemetryName: "wrexhamafc",
    customizeL10nId: "newtab-custom-widget-wrexhamafc",
    customizeEventSource: "WIDGET_WREXHAMAFC",
    order: 12,
    enabledPref: PREF_WIDGETS_WREXHAMAFC_ENABLED,
    sizePref: PREF_WREXHAMAFC_SIZE,
    defaultSize: "medium",
    validSizes: ["medium", "large"],
    hasSidebar: false,
    systemEnabledPref: PREF_WIDGETS_SYSTEM_WREXHAMAFC_ENABLED,
    trainhopEnabledKey: "wrexhamAFCEnabled",
    trainhopSizeKey: "wrexhamAFCSize",
    trainhopSidebarKey: null,
    widgetsSettingsVisibleKey: "wrexhamAFCVisible",
    widgetsSettingsEnabledKey: "wrexhamAFCEnabled",
    trainhopNamespace: "widgetWrexhamAFC",
    framed: true,
    card: "FramedWidgetCard",
    icon: "chrome://activity-stream/content/data/content/tippytop/images/wrexham@2x.png",
    l10nId: "newtab-custom-widget-wrexhamafc",
    menu: [
      {
        type: "choice",
        id: "view",
        l10nId: "newtab-widget-wrexhamafc-menu-view",
        pref: PREF_WREXHAMAFC_VIEW,
        options: [
          {
            value: "matches",
            l10nId: "newtab-widget-wrexhamafc-view-matches",
          },
          {
            value: "table",
            l10nId: "newtab-widget-wrexhamafc-view-table",
            size: "large",
          },
          {
            value: "fixtures",
            l10nId: "newtab-widget-wrexhamafc-view-fixtures",
            size: "large",
          },
        ],
      },
      {
        type: "action",
        id: "manage_wallpaper",
        l10nId: "newtab-widget-wrexhamafc-menu-wallpapers",
        action: "show-customize",
      },
    ],
  },
];

/**
 * Returns the saved widget IDs, then the remaining registry IDs.
 *
 * @param {string} orderPref - value of the widgets.order pref (CSV string)
 * @returns {string[]}
 */
export function getWidgetOrder(orderPref) {
  const registryIds = WIDGET_REGISTRY.map(w => w.id);
  if (!orderPref) {
    return registryIds;
  }
  const saved = [...new Set(orderPref.split(",").filter(id => id))];
  const appended = registryIds.filter(id => !saved.includes(id));
  return [...saved, ...appended];
}

/**
 * Returns the effective widget render order. The user's saved order wins;
 * a trainhop suggestion applies only when no user order is saved, with
 * trainhopConfig.widgetOrder.order taking precedence over
 * trainhopConfig.widgets.order so experiments can set it independently.
 * A trainhop value that is not a non-empty string is skipped.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @returns {string[]} ordered array of widget IDs
 */
export function resolveWidgetOrder(prefs) {
  const userOrder = prefs[PREF_WIDGETS_ORDER];
  if (userOrder) {
    return getWidgetOrder(userOrder);
  }
  const trainhopOrder = [
    prefs.trainhopConfig?.widgetOrder?.order,
    prefs.trainhopConfig?.widgets?.order,
  ].find(order => typeof order === "string" && order);
  return getWidgetOrder(trainhopOrder);
}

/**
 * The widget ids the user has pinned to Home, or null until they first pin or
 * unpin one, when the spaces config's default applies. An empty array is a
 * choice, so it is not null.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @returns {string[]|null}
 */
export function parsePinnedWidgetIds(prefs) {
  try {
    const ids = JSON.parse(prefs?.[PREF_HOME_WIDGETS]);
    if (Array.isArray(ids)) {
      return ids.filter(id => typeof id === "string");
    }
  } catch {}
  return null;
}

/**
 * Returns true once the profile's region is known and false
 * for a region-less profile.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @returns {boolean}
 */
export function isRegionResolved(prefs) {
  return Boolean(prefs.region);
}

/**
 * Returns true if the widget needs history and this profile records none, so it
 * could only ever render an empty state (Bug 2063207). An absent
 * `recordsHistory` counts as available, so a missing PrefsFeed broadcast cannot
 * hide a working widget.
 *
 * @param {object} widget - a WIDGET_REGISTRY entry
 * @param {object} prefs - current pref values from the Redux store
 * @returns {boolean}
 */
export function isWidgetDataUnavailable(widget, prefs) {
  return Boolean(widget.requiresHistory && prefs.recordsHistory === false);
}

/**
 * Returns the registry widgets, then the extension widgets.
 *
 * @param {WidgetRegistryEntry[]} registry - WIDGET_REGISTRY
 * @param {object} [extensions] - the ExtensionWidgets state from the
 *   Redux store, keyed by extension id
 * @returns {Array<WidgetRegistryEntry & {name?: string, enabled?: boolean, size?: string}>}
 */
export function getWidgets(registry, extensions = {}) {
  let registryWidgets = registry.filter(w => !w.extensionID);
  let extensionEntries = registry.filter(w => w.extensionID);
  let registryExtensionIDs = new Set(extensionEntries.map(w => w.extensionID));
  let extensionWidgets = Object.values(extensions).filter(
    w => !registryExtensionIDs.has(w.id)
  );
  let registryExtensionWidgets = extensionEntries
    .filter(w => extensions[w.extensionID])
    .map(w => ({ ...extensions[w.extensionID], ...w }));
  return [...registryWidgets, ...registryExtensionWidgets, ...extensionWidgets];
}

export const FRAMED_WIDGETS = WIDGET_REGISTRY.filter(w => w.framed);

/**
 * The sandbox of a framed widget's iframe. allow-same-origin is required by
 * the widget documents and is under security review. allow-forms lets a
 * widget submit its own forms, such as the Travel search.
 */
export const FRAMED_WIDGET_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox";

/**
 * Returns true if the endpoint starts with one of the comma-separated prefixes
 * in the discoverystream.endpoints pref.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @param {string} endpoint
 * @returns {boolean}
 */
export function isEndpointAllowlisted(prefs, endpoint) {
  return (prefs["discoverystream.endpoints"] ?? "")
    .split(",")
    .map(item => item.trim())
    .filter(item => item)
    .some(prefix => endpoint.startsWith(prefix));
}

export const FRAMED_STAGE_MERINO_ORIGIN =
  "https://merino.services.allizom.org/";

/**
 * Returns true if framed widgets may load their manifest from the stage
 * endpoint (widgets.framed.endpoint.stage): on Nightly when it points at stage
 * Merino, or on any build once it is covered by the discoverystream.endpoints
 * allowlist. This is not added to that allowlist's default because the list is
 * shared with other feeds, and a user value (set by Nimbus or the staging ads
 * toggle) would hide a new default.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @param {boolean} isNightlyBuild - AppConstants.NIGHTLY_BUILD
 * @returns {boolean}
 */
export function isFramedStageAllowed(prefs, isNightlyBuild) {
  const endpoint = prefs["widgets.framed.endpoint.stage"];
  if (!endpoint) {
    return false;
  }
  return (
    (isNightlyBuild && endpoint.startsWith(FRAMED_STAGE_MERINO_ORIGIN)) ||
    isEndpointAllowlisted(prefs, endpoint)
  );
}

/**
 * Returns true if a framed widget may load this URL. Framed widget URLs set the
 * iframe src and the origin the widget trusts for postMessage, so only https
 * URLs whose host ends with one of the comma-separated suffixes in the
 * widgets.framed.allowedHostSuffixes pref are accepted.
 *
 * @param {string} value - candidate document URL
 * @param {object} prefs - current pref values from the Redux store
 * @returns {boolean}
 */
export function isAllowedFrameUrl(value, prefs) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const suffixes = (prefs[PREF_FRAMED_WIDGETS_ALLOWED_HOST_SUFFIXES] ?? "")
    .split(",")
    .map(item => item.trim())
    .filter(item => item);
  return (
    url.protocol === "https:" &&
    suffixes.some(suffix => url.hostname.endsWith(suffix))
  );
}

/**
 * Returns the widget_source for user events from a widget's own content:
 * "iframe" for a framed widget, whose document sends them, "widget" otherwise.
 *
 * @param {object} widget - a WIDGET_REGISTRY entry
 * @returns {string}
 */
export function resolveWidgetEventSource(widget) {
  return widget?.framed ? WIDGET_SOURCES.IFRAME : WIDGET_SOURCES.WIDGET;
}

/**
 * Returns the widget_ready variant to record for a framed widget, or undefined
 * when the widget doesn't list it in frameVariants.
 *
 * @param {object} widget - a WIDGET_REGISTRY entry
 * @param {string} [variant] - the variant the widget's document sent
 * @returns {string|undefined}
 */
export function resolveFrameVariant(widget, variant) {
  return widget?.frameVariants?.includes(variant) ? variant : undefined;
}

export const LINK_ID_MAX_LENGTH = 16;

let warnedLinkId = false;

/**
 * Returns whether a link_id is already in the form normalizeLinkId keeps: one
 * of allowedIds, or a token of at most LINK_ID_MAX_LENGTH characters with at
 * most two digits.
 *
 * @param {string} value
 * @param {string[]} [allowedIds] - the widget's frameUserEvents.link_open
 * @returns {boolean}
 */
function isNormalizedLinkId(value, allowedIds = []) {
  return (
    allowedIds.includes(value) ||
    (/^[a-z0-9][a-z0-9_]*$/.test(value) &&
      value.length <= LINK_ID_MAX_LENGTH &&
      (value.match(/\d/g) ?? []).length <= 2)
  );
}

/**
 * Returns the action_value to record for a link_open's link_id. The id is
 * trimmed, lowercased and has its spaces and dashes turned into underscores.
 * It is kept when the widget lists it in frameUserEvents.link_open, or when it
 * is a token of at most LINK_ID_MAX_LENGTH characters with at most two digits.
 * Anything else (a URL, a UUID, a hash, an account, a date) is recorded as
 * "other": the open still counts, without its id. Warns once per page.
 *
 * @param {string} linkId
 * @param {string[]} [allowedIds] - the widget's frameUserEvents.link_open
 * @returns {string}
 */
export function normalizeLinkId(linkId, allowedIds = []) {
  const value = linkId
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (isNormalizedLinkId(value, allowedIds)) {
    return value;
  }
  if (!warnedLinkId) {
    warnedLinkId = true;
    // The id itself isn't logged, since it may be a URL or carry user data.
    console.warn(
      `A link_open link_id is not compatible with framed widget telemetry; expected a lowercase token of at most ${LINK_ID_MAX_LENGTH} characters with at most two digits. Recording "other".`
    );
  }
  return "other";
}

/**
 * Returns whether a framed widget's telemetry user_event may be recorded: its
 * user_action and any action_value must be listed in frameUserEvents. A
 * link_open is recorded for every framed widget whose action_value is already
 * in the form normalizeLinkId returns. It never warns.
 *
 * @param {object} widget - a WIDGET_REGISTRY entry
 * @param {{user_action: string, action_value?: string}} payload
 * @returns {boolean}
 */
export function isRecordedFrameUserEvent(
  widget,
  { user_action, action_value }
) {
  if (user_action === "link_open") {
    return (
      !!widget?.framed &&
      typeof action_value === "string" &&
      (action_value === "other" ||
        isNormalizedLinkId(action_value, widget.frameUserEvents?.link_open))
    );
  }
  const events = widget?.frameUserEvents;
  if (!events || !Object.hasOwn(events, user_action)) {
    return false;
  }
  return (
    action_value === undefined || events[user_action].includes(action_value)
  );
}

/**
 * Returns the document URL a widget's card should load and its frame state.
 *
 * A framed widget marked unavailable in the FramedWidgets state (its document
 * failed to load) is "hidden", even with an override. Otherwise the trainhop
 * namespace iframeSrcOverride wins and is treated as healthy; for a framed
 * widget it must also pass isAllowedFrameUrl. Otherwise a framed widget takes
 * its URL and state from the Merino frames manifest: it is "ok" while the
 * manifest has an enabled entry for it and "hidden" otherwise. A non-framed
 * widget loads its static src and is always "ok".
 *
 * @param {object} widget - a WIDGET_REGISTRY entry
 * @param {object} prefs - current pref values from the Redux store
 * @param {object} [framedWidgets] - the FramedWidgets state, keyed by widget id
 * @returns {{src: string, state: "ok" | "hidden"}}
 */
export function resolveWidgetFrame(widget, prefs, framedWidgets) {
  if (widget?.framed && framedWidgets?.[widget.id]?.unavailable) {
    return { src: "", state: "hidden" };
  }
  const override =
    widget?.trainhopNamespace &&
    prefs.trainhopConfig?.[widget.trainhopNamespace]?.iframeSrcOverride;
  if (override && (!widget.framed || isAllowedFrameUrl(override, prefs))) {
    return { src: override, state: "ok" };
  }
  if (!widget?.framed) {
    return { src: widget?.src || "", state: "ok" };
  }
  const frame = framedWidgets?.[widget.id];
  return frame?.url
    ? { src: frame.url, state: "ok" }
    : { src: "", state: "hidden" };
}

/**
 * Returns true if the widget is available to the user, based on the
 * system pref, the trainhopConfig.widgets addable key, or a
 * widgetsSettings.*Visible override (revealing a toggle also makes the widget
 * addable so the toggle is functional). Does not consider whether the user has
 * turned the widget on, or whether the widgets container is enabled.
 *
 * A retired widget is never addable, and neither is one whose data source the
 * profile has turned off (see isWidgetDataUnavailable).
 *
 * @param {object} widget - a WIDGET_REGISTRY entry
 * @param {object} prefs - current pref values from the Redux store
 * @returns {boolean}
 */
export function isWidgetAddable(widget, prefs) {
  if (widget.retired || isWidgetDataUnavailable(widget, prefs)) {
    return false;
  }
  if (prefs[widget.systemEnabledPref]) {
    return true;
  }
  if (!isRegionResolved(prefs)) {
    return false;
  }
  return Boolean(
    (widget.trainhopNamespace &&
      prefs.trainhopConfig?.[widget.trainhopNamespace]?.visible) ||
    prefs.trainhopConfig?.widgets?.[widget.trainhopEnabledKey] ||
    prefs.trainhopConfig?.widgetsSettings?.[widget.widgetsSettingsVisibleKey]
  );
}

/**
 * Returns true if this widget's toggle should be shown in the Customize menu.
 * For Weather it also decides whether its standalone row in
 * about:preferences#home is shown. A widget is shown when it is addable
 * (system pref, trainhopConfig.widgets, or widgetsSettings.*Visible) or when
 * the legacy `widgetsConfig` Nimbus variable enables it. Showing a toggle does NOT enable the widget — enablement is the
 * widget's own enabled pref, whose default can be overridden via
 * widgetsSettings.*Enabled.
 *
 * A retired widget gets no toggle, and neither does one with no data source;
 * both checked here too, to beat widgetsConfig.
 *
 * @param {object} widget - a WIDGET_REGISTRY entry
 * @param {object} prefs - current pref values from the Redux store
 * @returns {boolean}
 */
export function isWidgetToggleVisible(widget, prefs) {
  if (widget.retired || isWidgetDataUnavailable(widget, prefs)) {
    return false;
  }
  return Boolean(
    isWidgetAddable(widget, prefs) ||
    prefs.widgetsConfig?.[widget.trainhopEnabledKey]
  );
}

/**
 * Returns true if Weather may be shown at all: when system.showWeather,
 * trainhopConfig.widgetWeather.visible or trainhopConfig.weather.enabled is
 * set, or when widgetsSettings.weatherVisible
 * overrides both. Base.jsx uses it for the customize menu's Weather row and
 * the page-level Weather styling; the widgets panel uses it for its Weather
 * toggle.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @returns {boolean}
 */
export function isWeatherAvailable(prefs) {
  return Boolean(
    prefs["system.showWeather"] ||
    prefs.trainhopConfig?.widgetWeather?.visible ||
    prefs.trainhopConfig?.weather?.enabled ||
    prefs.trainhopConfig?.widgetsSettings?.weatherVisible
  );
}

/**
 * Returns true if the Widgets container/section toggle should be shown.
 * Additive across the system pref, the legacy `widgetsConfig` variable, the
 * `trainhopConfig.widgets.enabled` addable key, and the new
 * `trainhopConfig.widgetsSettings.enabled` override.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @returns {boolean}
 */
export function isWidgetsContainerVisible(prefs) {
  if (prefs["widgets.system.enabled"] || prefs.widgetsConfig?.enabled) {
    return true;
  }
  if (!isRegionResolved(prefs)) {
    return false;
  }
  return Boolean(
    prefs.trainhopConfig?.widgets?.enabled ||
    prefs.trainhopConfig?.widgetsSettings?.enabled
  );
}

/**
 * Returns whether the user has enabled the widget, read from its enabledPref
 * or its ExtensionWidgets enabled field.
 *
 * @param {object} widget - a widget entry
 * @param {object} prefs - current pref values from the Redux store
 * @returns {boolean}
 */
export function isWidgetUserEnabled(widget, prefs) {
  if (widget.extensionID) {
    return widget.enabled;
  }
  return prefs[widget.enabledPref];
}

/**
 * Returns true if widgets are on, the widget is addable, and the user enabled
 * it.
 *
 * @param {object} widget - a widget entry
 * @param {object} prefs - current pref values from the Redux store
 * @param {boolean} widgetsEnabled - value of the widgets.enabled container pref
 * @returns {boolean}
 */
export function isWidgetEnabled(widget, prefs, widgetsEnabled) {
  return Boolean(
    widgetsEnabled &&
    isWidgetAddable(widget, prefs) &&
    isWidgetUserEnabled(widget, prefs)
  );
}

/**
 * Returns a WIDGETS_EXTENSIONS_SET for an extension widget, or a SET_PREF of
 * its enabledPref.
 *
 * @param {object} widget - a widget entry
 * @param {boolean} enabled - whether to turn the widget on
 * @returns {object} an action routed to the main process
 */
export function setWidgetEnabled(widget, enabled) {
  if (widget.extensionID) {
    return ac.OnlyToMain({
      type: at.WIDGETS_EXTENSIONS_SET,
      data: { id: widget.extensionID, enabled },
    });
  }
  return ac.OnlyToMain({
    type: at.SET_PREF,
    data: { name: widget.enabledPref, value: enabled },
  });
}

/**
 * Returns a WIDGETS_EXTENSIONS_SET for an extension widget, or a SET_PREF of
 * its sizePref.
 *
 * @param {object} widget - a widget entry
 * @param {string} size - one of the widget's validSizes
 * @returns {object} an action routed to the main process
 */
export function setWidgetSize(widget, size) {
  if (widget.extensionID) {
    return ac.OnlyToMain({
      type: at.WIDGETS_EXTENSIONS_SET,
      data: { id: widget.extensionID, size },
    });
  }
  return ac.OnlyToMain({
    type: at.SET_PREF,
    data: { name: widget.sizePref, value: size },
  });
}

/**
 * Returns the effective size for a widget, applying priority:
 *   user-set pref > trainhop suggestion > registry defaultSize
 *
 * A sizePref value of "" means the user has not explicitly chosen a size,
 * so trainhop and defaultSize are consulted. Any non-empty value was written
 * by a user action (size picker, maximize/minimize button) and always wins.
 *
 * An extension widget returns its WidgetManager size.
 *
 * @param {object} widget - a widget entry
 * @param {object} prefs - current pref values from the Redux store
 * @returns {string}
 */
export function resolveWidgetSize(widget, prefs) {
  // @experiment(remove-conditional) { bug 2078816 }
  // Keep for spaces-thematic-v1.
  // A large widget fits a medium card.
  if (selectFirstSlotWidgetIds(prefs).has(widget.id)) {
    return "large";
  }
  if (widget.extensionID) {
    return widget.size;
  }
  const userPref = prefs[widget.sizePref];
  if (userPref) {
    return userPref;
  }
  const dedicatedSize = widget.trainhopNamespace
    ? prefs.trainhopConfig?.[widget.trainhopNamespace]?.size
    : null;
  const trainhopSize = widget.trainhopSizeKey
    ? prefs.trainhopConfig?.widgets?.[widget.trainhopSizeKey]
    : null;
  return dedicatedSize || trainhopSize || widget.defaultSize;
}

/**
 * Returns the chosen option of a WidgetMenuItem of type "choice": the one its
 * pref holds, or the first option while the pref holds none of them.
 *
 * @param {WidgetMenuItem} item - a choice
 * @param {object} prefs - current pref values from the Redux store
 * @returns {{value: string, l10nId: string, size?: string}}
 */
export function getChosenOption(item, prefs) {
  return (
    item.options.find(option => option.value === prefs[item.pref]) ??
    item.options[0]
  );
}

/**
 * Returns the size a widget is drawn at: resolveWidgetSize, grown for a
 * `card: "FramedWidgetCard"` widget to the largest size the chosen options of its menu
 * choices need when the layout allows widgets to be resized.
 *
 * @param {object} widget - a WIDGET_REGISTRY entry
 * @param {object} prefs - current pref values from the Redux store
 * @param {boolean} widgetsMayBeMaximized - whether the layout allows resizing
 * @returns {string}
 */
export function resolveWidgetDisplaySize(widget, prefs, widgetsMayBeMaximized) {
  const size = resolveWidgetSize(widget, prefs);
  if (!widgetsMayBeMaximized || widget.card !== "FramedWidgetCard") {
    return size;
  }
  const sizes = widget.validSizes ?? [];
  return (widget.menu ?? [])
    .filter(item => item.type === "choice")
    .map(item => getChosenOption(item, prefs).size)
    .reduce(
      (biggest, needed) =>
        sizes.indexOf(needed) > sizes.indexOf(biggest) ? needed : biggest,
      size
    );
}

/**
 * Returns whether the widget should be placed in the sidebar.
 * A trainhop override (trainhopSidebarKey) takes precedence over the
 * static registry hasSidebar flag when present.
 *
 * @param {object} widget - a WIDGET_REGISTRY entry
 * @param {object} prefs - current pref values from the Redux store
 * @returns {boolean}
 */
export function resolveWidgetHasSidebar(widget, prefs) {
  if (widget.trainhopSidebarKey) {
    const override = prefs.trainhopConfig?.widgets?.[widget.trainhopSidebarKey];
    if (override !== undefined) {
      return override;
    }
  }
  return widget.hasSidebar;
}

/**
 * Returns the one widget that renders in the inline-end sidebar, or null.
 *
 * The sidebar holds a single widget. When more than one qualifies to show, the
 * first in registry order wins and the rest stay in the widget row. The row and
 * the layout helpers read this too, so a widget never renders in both places.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @param {boolean} [widgetsEnabled] - the master toggle, passed explicitly when
 *   the spaces experiment is overriding it
 * @returns {object|null} a WIDGET_REGISTRY entry
 */
export function resolveSidebarWidget(
  prefs,
  widgetsEnabled = prefs["widgets.enabled"]
) {
  return (
    WIDGET_REGISTRY.find(
      w =>
        resolveWidgetHasSidebar(w, prefs) &&
        isWidgetEnabled(w, prefs, widgetsEnabled) &&
        resolveWidgetSize(w, prefs) === "small"
    ) ?? null
  );
}

/**
 * Returns true if the widget renders in the inline-end sidebar rather than the
 * content area.
 *
 * @param {object} widget - a WIDGET_REGISTRY entry
 * @param {object} prefs - current pref values from the Redux store
 * @param {boolean} [widgetsEnabled] - the master toggle, passed explicitly when
 *   the spaces experiment is overriding it
 * @returns {boolean}
 */
export function isWidgetInSidebar(
  widget,
  prefs,
  widgetsEnabled = prefs["widgets.enabled"]
) {
  return resolveSidebarWidget(prefs, widgetsEnabled) === widget;
}

/**
 * Returns true if at least one enabled widget renders in the content area rather
 * than the inline-end sidebar.
 *
 * Layout code needs this rather than isWidgetsContainerVisible, which is true
 * even when the user has hidden every widget.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @param {boolean} [widgetsEnabled] - the master toggle, passed explicitly when
 *   the spaces experiment is overriding it
 * @returns {boolean}
 */
export function hasContentAreaWidgets(
  prefs,
  widgetsEnabled = prefs["widgets.enabled"]
) {
  return WIDGET_REGISTRY.some(
    w =>
      isWidgetEnabled(w, prefs, widgetsEnabled) &&
      !isWidgetInSidebar(w, prefs, widgetsEnabled)
  );
}

/**
 * Picks the dedicated trainhopConfig.widgetPrivacy value when it has the
 * expected type, otherwise falls through to the shared trainhopConfig.widgets
 * key. A present-but-wrong-typed dedicated value is a recipe misconfig (e.g.
 * the string "0.4" where a number is required — the string form is only correct
 * for the pref, which cannot hold a float), so warn rather than silently
 * masking the shared key with a value that is about to be discarded.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @param {string} key - key in trainhopConfig.widgetPrivacy
 * @param {string} sharedKey - fallback key in trainhopConfig.widgets
 * @param {string} type - expected typeof result
 * @returns {*} the dedicated value, else the shared value, else undefined
 */
function resolvePrivacyTrainhopValue(prefs, key, sharedKey, type) {
  const dedicated = prefs.trainhopConfig?.widgetPrivacy?.[key];
  if (typeof dedicated === type) {
    return dedicated;
  }
  if (dedicated !== undefined) {
    console.warn(
      `trainhopConfig.widgetPrivacy.${key} is ${JSON.stringify(
        dedicated
      )}; expected a ${type}. Ignoring it.`
    );
  }
  return prefs.trainhopConfig?.widgets?.[sharedKey];
}

/**
 * Resolves the today-count at which the Privacy widget fires its "daily cap"
 * celebration message. This is NOT the display ceiling — the readout keeps
 * showing the real number past this point (see resolvePrivacyDisplayCount).
 * Priority: widgetPrivacy > widgets > pref > 100. Routed through this helper
 * (never the raw pref) per the trainhop-gate convention.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @returns {number}
 */
export function resolvePrivacyMaxCount(prefs) {
  return (
    resolvePrivacyTrainhopValue(
      prefs,
      "maxCount",
      "privacyMaxCount",
      "number"
    ) ||
    prefs[PREF_PRIVACY_MAX_COUNT] ||
    100
  );
}

/**
 * Resolves the ceiling for the tracker-count readout: above it the number
 * shows as "{cap}+" so it stays a tidy few characters. Default 999 (three
 * digits). Distinct from resolvePrivacyMaxCount (the daily-cap celebration
 * threshold). Priority: widgetPrivacy > widgets > pref > 999.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @returns {number}
 */
export function resolvePrivacyDisplayCount(prefs) {
  return (
    resolvePrivacyTrainhopValue(
      prefs,
      "maxDisplayCount",
      "privacyMaxDisplayCount",
      "number"
    ) ||
    prefs[PREF_PRIVACY_MAX_DISPLAY_COUNT] ||
    999
  );
}

/**
 * Resolves the Privacy widget "blank chance" — the probability (0..1) that an
 * eligible info message is suppressed to keep the experience calm. It's compared
 * against Math.random(), so it MUST be a 0–1 fraction (0.4 = 40%), not a percent.
 * A value > 1 (e.g. 40) would blank every message; guard against that by warning
 * and falling back to the default. Priority: widgetPrivacy > widgets > pref > 0.4.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @returns {number}
 */
export function resolvePrivacyBlankChance(prefs) {
  const DEFAULT = 0.4;
  const trainhop = resolvePrivacyTrainhopValue(
    prefs,
    "blankChance",
    "privacyBlankChance",
    "number"
  );
  // The pref is stored as a string ("0.4") because Firefox prefs have no float
  // type — a numeric default would land as 0 and silently disable blanks.
  // trainhopConfig comes from JSON, so it's already a number.
  const rawPref = prefs[PREF_PRIVACY_BLANK_CHANCE];
  const raw = typeof trainhop === "number" ? trainhop : parseFloat(rawPref);
  if (Number.isNaN(raw)) {
    // Warn on a present-but-unparseable value (a misconfig); stay quiet when
    // the pref is simply unset.
    if (rawPref !== undefined && rawPref !== "") {
      console.warn(
        `widgets.privacy.blankChance is ${JSON.stringify(
          rawPref
        )}; expected a 0-1 number. Using ${DEFAULT}.`
      );
    }
    return DEFAULT;
  }
  if (raw < 0 || raw > 1) {
    console.warn(
      `widgets.privacy.blankChance is ${raw}; expected a 0-1 fraction (0.4 = 40%). Using ${DEFAULT}.`
    );
    return DEFAULT;
  }
  return raw;
}

/**
 * Resolves whether the Privacy widget may show VPN promotional messages. Off by
 * default: not all users are eligible for the built-in VPN (unsupported region,
 * enterprise-managed, removed from the toolbar), and promoting an unavailable
 * feature erodes trust. An experiment can enable them for eligible cohorts — or
 * force them off. Priority: widgetPrivacy > widgets > pref > false.
 *
 * @param {object} prefs - current pref values from the Redux store
 * @returns {boolean}
 */
export function resolvePrivacyShowVpnMessages(prefs) {
  const trainhop = resolvePrivacyTrainhopValue(
    prefs,
    "showVpnMessages",
    "privacyShowVpnMessages",
    "boolean"
  );
  if (typeof trainhop === "boolean") {
    return trainhop;
  }
  return !!prefs[PREF_PRIVACY_SHOW_VPN_MESSAGES];
}

/**
 * Resolves how far the blocked-tracker count must climb before the count-up
 * celebration fires. Priority: widgetPrivacy > widgets > pref > 10 (HNT-2845).
 *
 * @param {object} prefs - current pref values from the Redux store
 * @returns {number}
 */
export function resolvePrivacyCelebrationThreshold(prefs) {
  const DEFAULT = 10;
  const trainhop = resolvePrivacyTrainhopValue(
    prefs,
    "celebrationThreshold",
    "privacyCelebrationThreshold",
    "number"
  );
  const raw =
    typeof trainhop === "number"
      ? trainhop
      : prefs[PREF_PRIVACY_CELEBRATION_THRESHOLD];
  // A zero or negative threshold would fire on every refresh.
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 1) {
    return DEFAULT;
  }
  return raw;
}

/**
 * Returns the list of widgets to disable when "hide all" is triggered.
 * A widget is included if it has no sidebar variant OR if it is currently
 * in the row (not the sidebar). An extension widget is included only when it
 * is in the row. Each entry carries the widget, its enabledPref, the telemetry
 * name, and whether it was active (for telemetry filtering).
 *
 * @param {WidgetRegistryEntry[]} widgets - the widgets from getWidgets
 * @param {object} prefs - current pref values from the Redux store
 * @param {object} widgetEnabledMap - map of widget id → boolean (currently active in row)
 * @returns {{ widget: object, enabledPref?: string, telemetryName: string, active: boolean }[]}
 */
export function getHideAllTargets(widgets, prefs, widgetEnabledMap) {
  return widgets
    .filter(
      w =>
        (!resolveWidgetHasSidebar(w, prefs) || widgetEnabledMap[w.id]) &&
        (!w.extensionID || widgetEnabledMap[w.id])
    )
    .map(w => ({
      widget: w,
      enabledPref: w.enabledPref,
      telemetryName: w.telemetryName,
      active: !!widgetEnabledMap[w.id],
    }));
}
