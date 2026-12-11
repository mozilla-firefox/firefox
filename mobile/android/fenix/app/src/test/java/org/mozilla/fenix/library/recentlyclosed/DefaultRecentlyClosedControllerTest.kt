/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.recentlyclosed

import androidx.navigation.NavController
import androidx.navigation.NavOptions
import io.mockk.Called
import io.mockk.coJustRun
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlin.test.assertNotNull
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.test.runTest
import mozilla.components.browser.state.action.BrowserAction
import mozilla.components.browser.state.action.RecentlyClosedAction
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.state.recover.TabState
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.concept.engine.prompt.ShareData
import mozilla.components.feature.recentlyclosed.RecentlyClosedTabsStorage
import mozilla.components.feature.tabs.TabsUseCases
import mozilla.components.support.test.middleware.CaptureActionsMiddleware
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.RecentlyClosedTabs
import org.mozilla.fenix.R
import org.mozilla.fenix.browser.browsingmode.BrowsingMode
import org.mozilla.fenix.browser.browsingmode.fakes.FakeBrowsingModeManager
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppState
import org.mozilla.fenix.components.share.ShareSheetChooserAction
import org.mozilla.fenix.components.share.ShareSource
import org.mozilla.fenix.components.usecases.FenixBrowserUseCases
import org.mozilla.fenix.components.usecases.ShareUseCases
import org.mozilla.fenix.ext.directionsEq
import org.mozilla.fenix.ext.optionsEq
import org.mozilla.fenix.helpers.FenixGleanTestRule
import org.mozilla.fenix.tabstray.redux.state.Page
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class DefaultRecentlyClosedControllerTest {
    private val navController: NavController = mockk(relaxed = true)
    private val fenixBrowserUseCases: FenixBrowserUseCases = mockk(relaxed = true)
    private var currentMode: BrowsingMode = BrowsingMode.Normal
    private var isPrivateScreenLocked = false
    private var requestPrivateAccessCount = 0

    private lateinit var browsingModeManager: FakeBrowsingModeManager

    private val captureActionsMiddleware = CaptureActionsMiddleware<BrowserState, BrowserAction>()
    private val browserStore: BrowserStore = BrowserStore(middleware = listOf(captureActionsMiddleware))
    private val recentlyClosedStore: RecentlyClosedFragmentStore = mockk(relaxed = true)
    private val tabsUseCases: TabsUseCases = mockk(relaxed = true)
    private val shareUseCases: ShareUseCases = mockk(relaxed = true)

    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    @Before
    fun setUp() {
        coJustRun { tabsUseCases.restore.invoke(any(), any(), true) }
    }

    @Test
    fun handleOpen() {
        val item = createFakeTab()
        currentMode = BrowsingMode.Private

        createController().handleOpen(item)

        assertEquals(BrowsingMode.Private, browsingModeManager.mode)
        verify { navController.navigate(R.id.browserFragment) }
        verify { fenixBrowserUseCases.loadUrlOrSearch(searchTermOrURL = item.url, newTab = true, private = true) }
    }

    @Test
    fun `GIVEN private browsing is unlocked WHEN tabs are opened in private tabs THEN open them in private mode and show the private tabs tray`() {
        val tabs = createFakeTabList(2)
        currentMode = BrowsingMode.Normal

        createController().handleOpen(tabs.toSet(), BrowsingMode.Private)

        assertEquals(BrowsingMode.Private, browsingModeManager.mode)
        verify(exactly = 0) { navController.navigate(R.id.browserFragment) }
        verify(exactly = 1) {
            navController.navigate(
                directionsEq(
                    RecentlyClosedFragmentDirections.actionGlobalTabManagementFragment(page = Page.PrivateTabs)
                )
            )
        }
        tabs.forEach { tab ->
            verify { fenixBrowserUseCases.loadUrlOrSearch(searchTermOrURL = tab.url, newTab = true, private = true) }
        }
        verify { recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.DeselectAll) }
        assertEquals(0, requestPrivateAccessCount)
        assertEquals(1, RecentlyClosedTabs.menuOpenInPrivateTab.testGetValue()!!.size)
        assertNull(RecentlyClosedTabs.menuOpenInPrivateTab.testGetValue()!!.single().extra)
        assertNull(RecentlyClosedTabs.menuOpenInNormalTab.testGetValue())
    }

    @Test
    fun `GIVEN private browsing mode WHEN tabs are opened in new tabs THEN open them in normal mode and show the normal tabs tray`() {
        val tabs = createFakeTabList(2)
        currentMode = BrowsingMode.Private

        createController().handleOpen(tabs.toSet(), BrowsingMode.Normal)

        assertEquals(BrowsingMode.Normal, browsingModeManager.mode)
        verify(exactly = 0) { navController.navigate(R.id.browserFragment) }
        verify(exactly = 1) {
            navController.navigate(
                directionsEq(RecentlyClosedFragmentDirections.actionGlobalTabManagementFragment(page = Page.NormalTabs))
            )
        }
        tabs.forEach { tab ->
            verify { fenixBrowserUseCases.loadUrlOrSearch(searchTermOrURL = tab.url, newTab = true, private = false) }
        }
        verify { recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.DeselectAll) }
        assertEquals(0, requestPrivateAccessCount)
        assertEquals(1, RecentlyClosedTabs.menuOpenInNormalTab.testGetValue()!!.size)
        assertNull(RecentlyClosedTabs.menuOpenInNormalTab.testGetValue()!!.single().extra)
        assertNull(RecentlyClosedTabs.menuOpenInPrivateTab.testGetValue())
    }

    @Test
    fun `GIVEN private browsing is locked WHEN tabs are opened in private tabs THEN request private access instead of opening them`() {
        val tabs = createFakeTabList(2)
        currentMode = BrowsingMode.Normal
        isPrivateScreenLocked = true

        createController().handleOpen(tabs.toSet(), BrowsingMode.Private)

        assertEquals(1, requestPrivateAccessCount)
        assertEquals(BrowsingMode.Normal, browsingModeManager.mode)
        verify { navController wasNot Called }
        verify(exactly = 0) { fenixBrowserUseCases.loadUrlOrSearch(any(), any(), any()) }
        verify(exactly = 0) { recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.DeselectAll) }
        assertNull(RecentlyClosedTabs.menuOpenInPrivateTab.testGetValue())
    }

    @Test
    fun `GIVEN private browsing is locked WHEN tabs are opened in new tabs THEN open them without requesting private access`() {
        val tabs = createFakeTabList(2)
        isPrivateScreenLocked = true

        createController().handleOpen(tabs.toSet(), BrowsingMode.Normal)

        assertEquals(0, requestPrivateAccessCount)
        tabs.forEach { tab ->
            verify { fenixBrowserUseCases.loadUrlOrSearch(searchTermOrURL = tab.url, newTab = true, private = false) }
        }
    }

    @Test
    fun `WHEN private access is verified THEN open the selected tabs in private mode and show the private tabs tray`() {
        val tabs = createFakeTabList(2)
        every { recentlyClosedStore.state.selectedTabs } returns tabs.toSet()

        createController().handlePrivateAccessVerified()

        assertEquals(BrowsingMode.Private, browsingModeManager.mode)
        verify(exactly = 0) { navController.navigate(R.id.browserFragment) }
        verify(exactly = 1) {
            navController.navigate(
                directionsEq(
                    RecentlyClosedFragmentDirections.actionGlobalTabManagementFragment(page = Page.PrivateTabs)
                )
            )
        }
        tabs.forEach { tab ->
            verify { fenixBrowserUseCases.loadUrlOrSearch(searchTermOrURL = tab.url, newTab = true, private = true) }
        }
        verify { recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.DeselectAll) }
        assertEquals(1, RecentlyClosedTabs.menuOpenInPrivateTab.testGetValue()!!.size)
    }

    @Test
    fun `GIVEN no tabs are selected WHEN private access is verified THEN do not open the browser`() {
        every { recentlyClosedStore.state.selectedTabs } returns emptySet()

        createController().handlePrivateAccessVerified()

        assertEquals(BrowsingMode.Normal, browsingModeManager.mode)
        verify { navController wasNot Called }
        verify(exactly = 0) { fenixBrowserUseCases.loadUrlOrSearch(any(), any(), any()) }
        assertNull(RecentlyClosedTabs.menuOpenInPrivateTab.testGetValue())
    }

    @Test
    fun `handle selecting first tab`() {
        val selectedTab = createFakeTab()
        every { recentlyClosedStore.state.selectedTabs } returns emptySet()
        assertNull(RecentlyClosedTabs.enterMultiselect.testGetValue())

        createController().handleSelect(selectedTab)

        verify { recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.Select(selectedTab)) }
        assertNotNull(RecentlyClosedTabs.enterMultiselect.testGetValue())
        assertEquals(1, RecentlyClosedTabs.enterMultiselect.testGetValue()!!.size)
        assertNull(RecentlyClosedTabs.enterMultiselect.testGetValue()!!.single().extra)
    }

    @Test
    fun `handle selecting a successive tab`() {
        val selectedTab = createFakeTab()
        every { recentlyClosedStore.state.selectedTabs } returns setOf(mockk())

        createController().handleSelect(selectedTab)

        verify { recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.Select(selectedTab)) }
        assertNull(RecentlyClosedTabs.enterMultiselect.testGetValue())
    }

    @Test
    fun `handle deselect last tab`() {
        val deselectedTab = createFakeTab()
        every { recentlyClosedStore.state.selectedTabs } returns setOf(deselectedTab)
        assertNull(RecentlyClosedTabs.exitMultiselect.testGetValue())

        createController().handleDeselect(deselectedTab)

        verify { recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.Deselect(deselectedTab)) }
        assertNotNull(RecentlyClosedTabs.exitMultiselect.testGetValue())
        assertEquals(1, RecentlyClosedTabs.exitMultiselect.testGetValue()!!.size)
        assertNull(RecentlyClosedTabs.exitMultiselect.testGetValue()!!.single().extra)
    }

    @Test
    fun `handle deselect a tab from others still selected`() {
        val deselectedTab = createFakeTab()
        every { recentlyClosedStore.state.selectedTabs } returns setOf(deselectedTab, mockk())

        createController().handleDeselect(deselectedTab)

        verify { recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.Deselect(deselectedTab)) }
        assertNull(RecentlyClosedTabs.exitMultiselect.testGetValue())
    }

    @Test
    fun handleDelete() {
        val item: TabState = mockk(relaxed = true)
        assertNull(RecentlyClosedTabs.deleteTab.testGetValue())

        createController().handleDelete(item)

        captureActionsMiddleware.assertFirstAction(RecentlyClosedAction.RemoveClosedTabAction::class) { action ->
            assertEquals(item, action.tab)
        }

        assertNotNull(RecentlyClosedTabs.deleteTab.testGetValue())
        assertEquals(1, RecentlyClosedTabs.deleteTab.testGetValue()!!.size)
        assertNull(RecentlyClosedTabs.deleteTab.testGetValue()!!.single().extra)
    }

    @Test
    fun `delete multiple tabs`() {
        val tabs = createFakeTabList(2)
        assertNull(RecentlyClosedTabs.menuDelete.testGetValue())

        createController().handleDelete(tabs.toSet())

        captureActionsMiddleware.assertFirstAction(RecentlyClosedAction.RemoveClosedTabAction::class) { action ->
            assertEquals(tabs[0], action.tab)
        }

        captureActionsMiddleware.assertLastAction(RecentlyClosedAction.RemoveClosedTabAction::class) { action ->
            assertEquals(tabs[1], action.tab)
        }

        assertNotNull(RecentlyClosedTabs.menuDelete.testGetValue())
        assertNull(RecentlyClosedTabs.menuDelete.testGetValue()!!.last().extra)
    }

    @Test
    fun handleNavigateToHistory() {
        assertNull(RecentlyClosedTabs.showFullHistory.testGetValue())

        createController().handleNavigateToHistory()

        verify {
            navController.navigate(
                directionsEq(RecentlyClosedFragmentDirections.actionGlobalHistoryFragment()),
                optionsEq(NavOptions.Builder().setPopUpTo(R.id.historyFragment, true).build()),
            )
        }
        assertNotNull(RecentlyClosedTabs.showFullHistory.testGetValue())
        assertEquals(1, RecentlyClosedTabs.showFullHistory.testGetValue()!!.size)
        assertNull(RecentlyClosedTabs.showFullHistory.testGetValue()!!.single().extra)
    }

    @Test
    fun `WHEN a single tab is shared THEN record telemetry and call share use cases with send to devices and QR code chooser actions`() {
        val tabs = createFakeTabList(1)
        assertNull(RecentlyClosedTabs.menuShare.testGetValue())

        createController().handleShare(tabs.toSet())

        val items = listOf(ShareData(url = tabs[0].url, title = tabs[0].title, private = tabs[0].private))
        verify {
            shareUseCases.shareItems(
                items = items,
                source = ShareSource.RECENTLY_CLOSED,
                chooserActions = listOf(ShareSheetChooserAction.SEND_TO_DEVICES, ShareSheetChooserAction.QR_CODE),
                navigateToShareFragment = any(),
            )
        }
        assertNotNull(RecentlyClosedTabs.menuShare.testGetValue())
        assertEquals(1, RecentlyClosedTabs.menuShare.testGetValue()!!.size)
        assertNull(RecentlyClosedTabs.menuShare.testGetValue()!!.single().extra)
    }

    @Test
    fun `WHEN multiple tabs are shared THEN record telemetry and call share use cases with send to devices chooser action`() {
        val tabs = createFakeTabList(2)
        assertNull(RecentlyClosedTabs.menuShare.testGetValue())

        createController().handleShare(tabs.toSet())

        val items =
            listOf(
                ShareData(url = tabs[0].url, title = tabs[0].title, private = tabs[0].private),
                ShareData(url = tabs[1].url, title = tabs[1].title, private = tabs[1].private),
            )
        verify {
            shareUseCases.shareItems(
                items = items,
                source = ShareSource.RECENTLY_CLOSED,
                chooserActions = listOf(ShareSheetChooserAction.SEND_TO_DEVICES),
                navigateToShareFragment = any(),
            )
        }
        assertNotNull(RecentlyClosedTabs.menuShare.testGetValue())
        assertEquals(1, RecentlyClosedTabs.menuShare.testGetValue()!!.size)
        assertNull(RecentlyClosedTabs.menuShare.testGetValue()!!.single().extra)
    }

    @Test
    fun handleRestore() = runTest {
        val item: TabState = mockk(relaxed = true)
        currentMode = BrowsingMode.Normal

        assertNull(RecentlyClosedTabs.openTab.testGetValue())

        createController(scope = this).handleRestore(item)
        testScheduler.advanceUntilIdle()

        coVerify { tabsUseCases.restore.invoke(eq(item), any(), true) }
        verify { navController.navigate(R.id.browserFragment) }
        assertNotNull(RecentlyClosedTabs.openTab.testGetValue())
        assertEquals(1, RecentlyClosedTabs.openTab.testGetValue()!!.size)
        assertNull(RecentlyClosedTabs.openTab.testGetValue()!!.single().extra)
    }

    @Test
    fun `GIVEN normal browsing mode WHEN handleRestore is called THEN restore and nav to browser`() = runTest {
        val item: TabState = mockk(relaxed = true)
        val controller = createController(scope = this)

        assertNull(RecentlyClosedTabs.openTab.testGetValue())

        currentMode = BrowsingMode.Normal

        controller.handleRestore(item)

        testScheduler.advanceUntilIdle()

        coVerify { tabsUseCases.restore.invoke(eq(item), any(), true) }

        captureActionsMiddleware.assertFirstAction(RecentlyClosedAction.RemoveClosedTabAction::class) { action ->
            assertEquals(item, action.tab)
        }

        verify { navController.navigate(R.id.browserFragment) }
    }

    @Test
    fun `GIVEN private browsing mode WHEN handleRestore is called THEN handleOpen is invoked with private mode`() =
        runTest {
            val item = createFakeTab()
            currentMode = BrowsingMode.Private
            val controller = createController(scope = this)

            assertNull(RecentlyClosedTabs.openTab.testGetValue())

            controller.handleRestore(item)

            testScheduler.advanceUntilIdle()

            assertEquals(BrowsingMode.Private, browsingModeManager.mode)
            verify { fenixBrowserUseCases.loadUrlOrSearch(searchTermOrURL = item.url, newTab = true, private = true) }
        }

    @Test
    fun `exist multi-select mode when back is pressed`() {
        every { recentlyClosedStore.state.selectedTabs } returns createFakeTabList(3).toSet()
        assertNull(RecentlyClosedTabs.exitMultiselect.testGetValue())

        createController().handleBackPressed()

        verify { recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.DeselectAll) }
        assertNotNull(RecentlyClosedTabs.exitMultiselect.testGetValue())
        assertEquals(1, RecentlyClosedTabs.exitMultiselect.testGetValue()!!.size)
        assertNull(RecentlyClosedTabs.exitMultiselect.testGetValue()!!.single().extra)
    }

    @Test
    fun `report closing the fragment when back is pressed`() {
        every { recentlyClosedStore.state.selectedTabs } returns emptySet()
        assertNull(RecentlyClosedTabs.closed.testGetValue())

        createController().handleBackPressed()

        verify(exactly = 0) { recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.DeselectAll) }
        assertNotNull(RecentlyClosedTabs.closed.testGetValue())
        assertEquals(1, RecentlyClosedTabs.closed.testGetValue()!!.size)
        assertNull(RecentlyClosedTabs.closed.testGetValue()!!.single().extra)
    }

    @Test
    fun `GIVEN tabs are selected WHEN navigate up is clicked THEN exit multi-select mode and stay on the screen`() {
        every { recentlyClosedStore.state.selectedTabs } returns createFakeTabList(2).toSet()

        createController().handleNavigateUp()

        verify { recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.DeselectAll) }
        verify(exactly = 0) { navController.popBackStack() }
        assertEquals(1, RecentlyClosedTabs.exitMultiselect.testGetValue()!!.size)
    }

    @Test
    fun `GIVEN no tabs are selected WHEN navigate up is clicked THEN pop the back stack`() {
        every { recentlyClosedStore.state.selectedTabs } returns emptySet()

        createController().handleNavigateUp()

        verify { navController.popBackStack() }
        verify(exactly = 0) { recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.DeselectAll) }
        assertEquals(1, RecentlyClosedTabs.closed.testGetValue()!!.size)
    }

    @Test
    fun `GIVEN the browser is in the back stack WHEN close is clicked THEN pop back to the browser`() {
        every { navController.popBackStack(R.id.browserFragment, false) } returns true
        assertNull(RecentlyClosedTabs.menuClose.testGetValue())

        createController().handleClose()

        verify { navController.popBackStack(R.id.browserFragment, false) }
        verify(exactly = 0) { navController.popBackStack(R.id.homeFragment, false) }
        assertEquals(1, RecentlyClosedTabs.menuClose.testGetValue()!!.size)
        assertNull(RecentlyClosedTabs.menuClose.testGetValue()!!.single().extra)
    }

    @Test
    fun `GIVEN the browser is not in the back stack WHEN close is clicked THEN pop back to the homepage`() {
        every { navController.popBackStack(R.id.browserFragment, false) } returns false

        createController().handleClose()

        verify { navController.popBackStack(R.id.homeFragment, false) }
        assertEquals(1, RecentlyClosedTabs.menuClose.testGetValue()!!.size)
    }

    private fun createController(scope: CoroutineScope = CoroutineScope(Dispatchers.IO)): RecentlyClosedController {
        browsingModeManager = FakeBrowsingModeManager(currentMode)
        return DefaultRecentlyClosedController(
            appStore = AppStore(initialState = AppState(isPrivateScreenLocked = isPrivateScreenLocked)),
            browsingModeManager = browsingModeManager,
            navController = navController,
            browserStore = browserStore,
            recentlyClosedStore = recentlyClosedStore,
            recentlyClosedTabsStorage = RecentlyClosedTabsStorage(testContext, mockk(), mockk()),
            tabsUseCases = tabsUseCases,
            shareUseCases = shareUseCases,
            fenixBrowserUseCases = fenixBrowserUseCases,
            requestPrivateAccess = { requestPrivateAccessCount++ },
            lifecycleScope = scope,
        )
    }

    private fun createFakeTab(id: String = "FakeId", url: String = "www.fake.com"): TabState = TabState(id, url)

    private fun createFakeTabList(size: Int): List<TabState> {
        val fakeTabs = mutableListOf<TabState>()
        for (i in 0 until size) {
            fakeTabs.add(createFakeTab(id = "FakeId$i"))
        }

        return fakeTabs
    }
}
