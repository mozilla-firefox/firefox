/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.browser.menu

import androidx.navigation.NavOptions
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import mozilla.components.compose.base.text.Text
import mozilla.components.compose.menu.data.MenuItem
import mozilla.components.compose.menu.data.MenuItemTitle
import mozilla.components.compose.menu.data.StandardMenuItem
import mozilla.components.compose.menu.store.MenuEvent
import mozilla.components.compose.menu.ui.MenuItemIconRes
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.NavGraphDirections
import org.mozilla.fenix.R
import org.mozilla.fenix.components.menu.MenuHost
import org.mozilla.fenix.components.menu.MenuItemProvider
import org.mozilla.fenix.components.menu.MenuTarget
import org.mozilla.fenix.components.menu.store.MenuAction
import org.mozilla.fenix.components.usecases.FenixBrowserUseCases
import org.mozilla.fenix.utils.Settings

/**
 * [MenuItemProvider] for the menu item allowing users to go to the homepage.
 *
 * @param target What the menu is for.
 * @param fenixBrowserUseCases Used to load the homepage in the current tab.
 * @param settings Used to know whether the homepage is shown in a tab.
 */
class HomeMenuItemProvider(
    private val target: MenuTarget,
    private val fenixBrowserUseCases: FenixBrowserUseCases,
    private val settings: Settings,
) : MenuItemProvider {
    override val itemsFlow: StateFlow<List<MenuItem>> =
        if (target == MenuTarget.CustomizeMenu) {
            MutableStateFlow(listOf(DEFAULT_MENU_ITEM))
        } else {
            MutableStateFlow(listOf(DEFAULT_MENU_ITEM.copy(onClickEvent = MenuAction.Navigate.Home)))
        }

    override fun handles(event: MenuEvent) = target != MenuTarget.Preview && event == MenuAction.Navigate.Home

    override fun onEvent(event: MenuEvent, menu: MenuHost) {
        if (settings.enableHomepageAsNewTab) {
            menu.dismiss()
            fenixBrowserUseCases.navigateToHomepage()
        } else {
            menu.navigate(
                directions = NavGraphDirections.actionGlobalHome(),
                navOptions = NavOptions.Builder().setPopUpTo(R.id.homeFragment, true).build(),
            )
        }
    }

    companion object {
        private val DEFAULT_MENU_ITEM =
            StandardMenuItem(
                title = MenuItemTitle(Text.Resource(R.string.browser_menu_homepage)),
                icon = MenuItemIconRes(iconsR.drawable.mozac_ic_home_24),
            )
    }
}
