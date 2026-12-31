/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.browser.menu

import androidx.navigation.NavOptions
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import mozilla.components.compose.base.text.Text
import mozilla.components.compose.menu.data.MenuItemTitle
import mozilla.components.compose.menu.data.StandardMenuItem
import mozilla.components.compose.menu.ui.MenuItemIconRes
import mozilla.components.ui.icons.R as iconsR
import org.junit.Test
import org.mozilla.fenix.NavGraphDirections
import org.mozilla.fenix.R
import org.mozilla.fenix.components.menu.MenuTarget
import org.mozilla.fenix.components.menu.fake.FakeMenuHost
import org.mozilla.fenix.components.menu.store.MenuAction
import org.mozilla.fenix.components.usecases.FenixBrowserUseCases
import org.mozilla.fenix.utils.Settings

class HomeMenuItemProviderTest {
    private val fenixBrowserUseCases: FenixBrowserUseCases = mockk(relaxed = true)
    private val settings: Settings = mockk(relaxed = true)

    @Test
    fun `GIVEN target is BrowserTab WHEN building the menu item THEN offer going to the homepage`() {
        val provider = createProvider(MenuTarget.BrowserTab)

        assertEquals(
            StandardMenuItem(
                title = MenuItemTitle(Text.Resource(R.string.browser_menu_homepage)),
                icon = MenuItemIconRes(iconsR.drawable.mozac_ic_home_24),
                onClickEvent = MenuAction.Navigate.Home,
            ),
            provider.itemsFlow.value.single(),
        )
        assertTrue(provider.handles(MenuAction.Navigate.Home))
    }

    @Test
    fun `GIVEN target is CustomizeMenu WHEN building the menu item THEN offer default item without onClickEvent`() {
        val provider = createProvider(MenuTarget.CustomizeMenu)

        val item = provider.itemsFlow.value.single() as StandardMenuItem
        assertEquals(MenuItemTitle(Text.Resource(R.string.browser_menu_homepage)), item.title)
        assertEquals(MenuItemIconRes(iconsR.drawable.mozac_ic_home_24), item.icon)
        assertNull(item.onClickEvent)
    }

    @Test
    fun `GIVEN target is Preview WHEN checking handled events THEN return false`() {
        val provider = createProvider(MenuTarget.Preview)

        assertFalse(provider.handles(MenuAction.Navigate.Home))
    }

    @Test
    fun `GIVEN homepage as new tab is enabled WHEN clicking the item THEN close the menu and load the homepage`() {
        every { settings.enableHomepageAsNewTab } returns true
        val menu = FakeMenuHost()

        createProvider().onEvent(MenuAction.Navigate.Home, menu)

        assertTrue(menu.isDismissed)
        verify { fenixBrowserUseCases.navigateToHomepage() }
    }

    @Test
    fun `GIVEN homepage as new tab is disabled WHEN clicking the item THEN open a new homepage in place of any shown before`() {
        every { settings.enableHomepageAsNewTab } returns false
        val menu = FakeMenuHost()

        createProvider().onEvent(MenuAction.Navigate.Home, menu)

        assertEquals(NavGraphDirections.actionGlobalHome(), menu.directions)
        assertEquals(NavOptions.Builder().setPopUpTo(R.id.homeFragment, true).build(), menu.navOptions)
        verify(exactly = 0) { fenixBrowserUseCases.navigateToHomepage() }
    }

    private fun createProvider(target: MenuTarget = MenuTarget.BrowserTab) =
        HomeMenuItemProvider(
            target = target,
            fenixBrowserUseCases = fenixBrowserUseCases,
            settings = settings,
        )
}
