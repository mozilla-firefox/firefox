/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Globals that browser.xhtml's scripts define on the browser window. A project
// with modules that run in that window names this file in its tsconfig
// `include`. browser-window-globals.d.ts declares their types. The system
// modules the window also holds are left out: a module imports those itself.

/// <reference path="./browser-window-globals.d.ts" />

type Tabbrowser = BrowserWindow.Tabbrowser;

declare var gBrowser: BrowserWindow["gBrowser"];
declare var gCustomizeMode: BrowserWindow["gCustomizeMode"];
declare var CustomizationHandler: BrowserWindow["CustomizationHandler"];
declare var gInitialPages: BrowserWindow["gInitialPages"];
declare var gMultiProcessBrowser: BrowserWindow["gMultiProcessBrowser"];
declare var gURLBar: BrowserWindow["gURLBar"];
declare var delayedStartupPromise: BrowserWindow["delayedStartupPromise"];
declare var RTL_UI: BrowserWindow["RTL_UI"];
declare const gReduceMotion: BrowserWindow["gReduceMotion"];
declare const TAB_DROP_TYPE: BrowserWindow["TAB_DROP_TYPE"];

declare var isBlankPageURL: BrowserWindow["isBlankPageURL"];
declare var isElementVisible: BrowserWindow["isElementVisible"];
declare var isInitialPage: BrowserWindow["isInitialPage"];
declare var CreateContainerTabMenu: BrowserWindow["CreateContainerTabMenu"];
declare var createUserContextMenu: BrowserWindow["createUserContextMenu"];
declare var showFullScreenViewContextMenuItems: BrowserWindow["showFullScreenViewContextMenuItems"];
declare var UpdatePopupNotificationsVisibility: BrowserWindow["UpdatePopupNotificationsVisibility"];
declare var openPreferences: BrowserWindow["openPreferences"];
declare var openTrustedLinkIn: BrowserWindow["openTrustedLinkIn"];

declare var gBrowserInit: BrowserWindow["gBrowserInit"];
declare var BrowserCommands: BrowserWindow["BrowserCommands"];
declare var CustomTitlebar: BrowserWindow["CustomTitlebar"];
declare var SidebarController: BrowserWindow["SidebarController"];
declare var gSync: BrowserWindow["gSync"];
declare var gSharedTabWarning: BrowserWindow["gSharedTabWarning"];
declare var gKeywordURIFixup: BrowserWindow["gKeywordURIFixup"];
declare var gNavToolbox: BrowserWindow["gNavToolbox"];
declare var gNavigatorBundle: BrowserWindow["gNavigatorBundle"];
declare const DynamicShortcutTooltip: BrowserWindow["DynamicShortcutTooltip"];
declare const gClickAndHoldListenersOnElement: BrowserWindow["gClickAndHoldListenersOnElement"];
declare var FirefoxViewHandler: BrowserWindow["FirefoxViewHandler"];
declare var XULBrowserWindow: BrowserWindow["XULBrowserWindow"];
declare var MousePosTracker: BrowserWindow["MousePosTracker"];
declare var PanelUI: BrowserWindow["PanelUI"];
declare var gTabsPanel: BrowserWindow["gTabsPanel"];
declare var ctrlTab: BrowserWindow["ctrlTab"];
declare var ZoomManager: BrowserWindow["ZoomManager"];
declare var StatusPanel: BrowserWindow["StatusPanel"];
declare var TabBarVisibility: BrowserWindow["TabBarVisibility"];
declare var TabContextMenu: BrowserWindow["TabContextMenu"];
