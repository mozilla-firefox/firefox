/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.menu.middleware

import mozilla.components.lib.state.Action
import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.State
import mozilla.components.lib.state.Store
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.fenix.GleanMetrics.AppMenu
import org.mozilla.fenix.GleanMetrics.CustomizeMenu
import org.mozilla.fenix.GleanMetrics.Events
import org.mozilla.fenix.GleanMetrics.HomeMenu
import org.mozilla.fenix.GleanMetrics.ReaderMode
import org.mozilla.fenix.GleanMetrics.Translations
import org.mozilla.fenix.components.menu.MenuAccessPoint
import org.mozilla.fenix.components.menu.store.MenuAction

/**
 * A [Middleware] for recording telemetry based on [MenuAction]s dispatched to a menu store.
 *
 * @param accessPoint The [MenuAccessPoint] that was used to navigate to the menu dialog.
 */
@Suppress("CyclomaticComplexMethod", "LongMethod", "CognitiveComplexMethod")
class MenuTelemetryMiddleware<S : State, A : Action>(private val accessPoint: MenuAccessPoint) : Middleware<S, A> {
    private val menuSource: String?
        get() =
            when (accessPoint) {
                MenuAccessPoint.Home -> "home_menu"
                MenuAccessPoint.Browser -> "browser_menu"
                MenuAccessPoint.External,
                MenuAccessPoint.Preview -> null
            }

    private val customizeMenuBannerSource: String?
        get() =
            when (accessPoint) {
                MenuAccessPoint.Home -> "home_menu_banner"
                MenuAccessPoint.Browser -> "browser_menu_banner"
                MenuAccessPoint.External,
                MenuAccessPoint.Preview -> null
            }

    private val customizeMenuBannerMenu: String?
        get() =
            when (accessPoint) {
                MenuAccessPoint.Home -> "home_menu"
                MenuAccessPoint.Browser -> "browser_menu"
                MenuAccessPoint.External,
                MenuAccessPoint.Preview -> null
            }

    override fun invoke(
        store: Store<S, A>,
        next: (A) -> Unit,
        action: A,
    ) {
        next(action)

        if (accessPoint == MenuAccessPoint.Preview) return

        when (action) {
            MenuAction.Navigate.CustomizeHomepage ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "customize_homepage"))

            MenuAction.AddBookmark ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "add_bookmark"))

            is MenuAction.Navigate.EditBookmark ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "edit_bookmark"))

            MenuAction.AddShortcut ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "add_to_top_sites"))

            MenuAction.RemoveShortcut ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "remove_from_top_sites"))

            MenuAction.Navigate.AddToHomeScreen ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "add_to_homescreen"))

            MenuAction.Navigate.Bookmarks ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "bookmarks"))

            MenuAction.Navigate.Downloads ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "downloads"))

            MenuAction.Navigate.History ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "history"))

            MenuAction.Navigate.ManageExtensions ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "addons_manager"))

            is MenuAction.Navigate.MozillaAccount -> {
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "sync_account"))
                AppMenu.signIntoSync.add()
            }

            MenuAction.OpenInApp -> Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "open_in_app"))

            MenuAction.Navigate.Passwords ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "passwords"))

            MenuAction.Navigate.Settings -> {
                when (accessPoint) {
                    MenuAccessPoint.Browser ->
                        Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "settings"))

                    MenuAccessPoint.Home -> HomeMenu.settingsItemClicked.record(NoExtras())

                    MenuAccessPoint.External -> Unit
                }
            }

            is MenuAction.Navigate.Back ->
                Events.browserMenuAction.record(
                    Events.BrowserMenuActionExtra(
                        item =
                            when {
                                action.viewHistory && accessPoint == MenuAccessPoint.External ->
                                    "custom_back_long_press"
                                action.viewHistory -> "back_long_press"
                                accessPoint == MenuAccessPoint.External -> "custom_back"
                                else -> "back"
                            }
                    )
                )

            is MenuAction.Navigate.Forward ->
                Events.browserMenuAction.record(
                    Events.BrowserMenuActionExtra(
                        item =
                            when {
                                action.viewHistory && accessPoint == MenuAccessPoint.External ->
                                    "custom_forward_long_press"
                                action.viewHistory -> "forward_long_press"
                                accessPoint == MenuAccessPoint.External -> "custom_forward"
                                else -> "forward"
                            }
                    )
                )

            is MenuAction.Navigate.Reload ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "reload"))

            is MenuAction.Navigate.Stop -> Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "stop"))

            MenuAction.Navigate.Share ->
                Events.browserMenuAction.record(
                    Events.BrowserMenuActionExtra(
                        item =
                            when (accessPoint) {
                                MenuAccessPoint.External -> "custom_share"
                                else -> "share"
                            }
                    )
                )

            MenuAction.Navigate.Translate -> {
                Translations.action.record(Translations.ActionExtra(item = "main_flow_browser"))

                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "translate"))
            }

            MenuAction.MoveToNonPrivateTab ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "move_to_non_private_tab"))

            MenuAction.DeleteBrowsingDataAndQuit ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "quit"))

            MenuAction.FindInPage ->
                Events.browserMenuAction.record(
                    Events.BrowserMenuActionExtra(
                        item =
                            when (accessPoint) {
                                MenuAccessPoint.External -> "custom_find_in_page"
                                else -> "find_in_page"
                            }
                    )
                )

            is MenuAction.DefaultBrowserMenuBannerClicked ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "menu_banner"))

            MenuAction.DefaultBrowserMenuBannerDismissed ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "dismiss_menu_banner"))

            MenuAction.CustomizeMenuBannerShown ->
                CustomizeMenu.bannerShown.record(CustomizeMenu.BannerShownExtra(source = customizeMenuBannerMenu))

            MenuAction.CustomizeMenuBannerClicked ->
                CustomizeMenu.launched.record(CustomizeMenu.LaunchedExtra(source = customizeMenuBannerSource))

            MenuAction.CustomizeMenuBannerDismissed ->
                CustomizeMenu.bannerDismissed.record(
                    CustomizeMenu.BannerDismissedExtra(source = customizeMenuBannerMenu)
                )

            MenuAction.CustomizeMenuPopupClicked ->
                CustomizeMenu.launched.record(CustomizeMenu.LaunchedExtra(source = menuSource))

            MenuAction.CustomizeReaderView -> ReaderMode.appearance.record(NoExtras())

            is MenuAction.RequestDesktopSite ->
                Events.browserMenuAction.record(
                    Events.BrowserMenuActionExtra(
                        item =
                            when (accessPoint) {
                                MenuAccessPoint.External -> "custom_desktop_view_on"
                                else -> "desktop_view_on"
                            }
                    )
                )

            is MenuAction.RequestMobileSite ->
                Events.browserMenuAction.record(
                    Events.BrowserMenuActionExtra(
                        item =
                            when (accessPoint) {
                                MenuAccessPoint.External -> "custom_desktop_view_off"
                                else -> "desktop_view_off"
                            }
                    )
                )

            MenuAction.OpenInFirefox ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "open_in_fenix"))

            MenuAction.Navigate.DiscoverMoreExtensions -> {
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "discover_more_extensions"))
            }

            is MenuAction.Navigate.AddonDetails -> {
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "addon_details"))
            }

            is MenuAction.InstallAddon -> {
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "install_addon"))
            }

            is MenuAction.Navigate.InstalledAddonDetails -> {
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "installed_addon_details"))
            }

            is MenuAction.WebExtensionActionClicked -> {
                Events.browserMenuAction.record(
                    Events.BrowserMenuActionExtra(item = "web_extension_browser_action_clicked")
                )
            }

            is MenuAction.Navigate.WebCompatReporter -> {
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "report_broken_site"))
            }

            is MenuAction.Navigate.OpenTabGroupFlow -> {
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = action.entryPoint.telemetryName))
            }

            MenuAction.Navigate.Home -> Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "home"))

            MenuAction.Navigate.NewTab ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "new_tab"))

            MenuAction.Navigate.NewPrivateTab ->
                Events.browserMenuAction.record(Events.BrowserMenuActionExtra(item = "new_private_tab"))

            MenuAction.Navigate.Summarizer,
            MenuAction.InitAction,
            is MenuAction.CustomMenuItemAction,
            is MenuAction.InstallAddonFailed,
            is MenuAction.InstallAddonSuccess,
            is MenuAction.OnSummarizationMenuExposed,
            is MenuAction.UpdateIPProtectionMenuState,
            is MenuAction.OnMoreMenuClicked,
            is MenuAction.OnExtensionsMenuClicked,
            is MenuAction.Navigate.IPProtectionSettings -> Unit
        }
    }
}
