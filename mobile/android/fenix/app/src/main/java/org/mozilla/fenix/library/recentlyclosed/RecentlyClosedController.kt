/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.recentlyclosed

import androidx.navigation.NavController
import androidx.navigation.NavOptions
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import mozilla.components.browser.state.action.RecentlyClosedAction
import mozilla.components.browser.state.state.recover.TabState
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.concept.engine.prompt.ShareData
import mozilla.components.feature.recentlyclosed.RecentlyClosedTabsStorage
import mozilla.components.feature.tabs.TabsUseCases
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.fenix.GleanMetrics.RecentlyClosedTabs
import org.mozilla.fenix.R
import org.mozilla.fenix.browser.browsingmode.BrowsingMode
import org.mozilla.fenix.browser.browsingmode.BrowsingModeManager
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.share.ShareSheetChooserAction
import org.mozilla.fenix.components.share.ShareSource
import org.mozilla.fenix.components.usecases.FenixBrowserUseCases
import org.mozilla.fenix.components.usecases.ShareUseCases
import org.mozilla.fenix.ext.openToBrowser
import org.mozilla.fenix.tabstray.redux.state.Page

@Suppress("TooManyFunctions")
interface RecentlyClosedController {
    /** [TabState] to get the state of the tab. */
    fun handleOpen(tab: TabState)

    /**
     * Opens the given recently closed tabs as new tabs in the given browsing mode and shows the tabs tray page of that
     * browsing mode.
     *
     * @param tabs The recently closed tabs to open.
     * @param mode The [BrowsingMode] to open the tabs in.
     */
    fun handleOpen(tabs: Set<TabState>, mode: BrowsingMode)

    /**
     * Opens the selected recently closed tabs in private tabs and shows the private tabs tray once the user has
     * unlocked private browsing.
     */
    fun handlePrivateAccessVerified()

    fun handleDelete(tab: TabState)

    fun handleDelete(tabs: Set<TabState>)

    fun handleShare(tabs: Set<TabState>)

    fun handleNavigateToHistory()

    fun handleRestore(item: TabState)

    fun handleSelect(tab: TabState)

    fun handleDeselect(tab: TabState)

    fun handleBackPressed(): Boolean

    /** Leaves multi-select mode if it is active, otherwise navigates up from the Recently closed tabs screen. */
    fun handleNavigateUp()

    /** Closes the Recently closed tabs screen and returns to the browser or the homepage. */
    fun handleClose()
}

/**
 * Default implementation of [RecentlyClosedController] that handles the user actions on the Recently closed tabs
 * screen.
 *
 * @param appStore [AppStore] used to check whether the private browsing screen is locked.
 * @param browsingModeManager [BrowsingModeManager] used to read and switch the current browsing mode.
 * @param navController [NavController] used to navigate away from the Recently closed tabs screen.
 * @param browserStore [BrowserStore] holding the recently closed tabs.
 * @param recentlyClosedStore [RecentlyClosedFragmentStore] holding the state of the Recently closed tabs screen.
 * @param recentlyClosedTabsStorage [RecentlyClosedTabsStorage] used to restore the engine state of a closed tab.
 * @param tabsUseCases [TabsUseCases] used to restore a closed tab.
 * @param shareUseCases [ShareUseCases] used to share the selected tabs.
 * @param fenixBrowserUseCases [FenixBrowserUseCases] used to open closed tabs as new tabs.
 * @param requestPrivateAccess Requests the user to authenticate to unlock private browsing. On success,
 *   [handlePrivateAccessVerified] is expected to be called.
 * @param lifecycleScope [CoroutineScope] used to restore a closed tab.
 */
@Suppress("TooManyFunctions", "LongParameterList")
class DefaultRecentlyClosedController(
    private val appStore: AppStore,
    private val browsingModeManager: BrowsingModeManager,
    private val navController: NavController,
    private val browserStore: BrowserStore,
    private val recentlyClosedStore: RecentlyClosedFragmentStore,
    private val recentlyClosedTabsStorage: RecentlyClosedTabsStorage,
    private val tabsUseCases: TabsUseCases,
    private val shareUseCases: ShareUseCases,
    private val fenixBrowserUseCases: FenixBrowserUseCases,
    private val requestPrivateAccess: () -> Unit,
    private val lifecycleScope: CoroutineScope,
) : RecentlyClosedController {
    override fun handleOpen(tab: TabState) {
        openInNewTabs(listOf(tab), browsingModeManager.mode)
    }

    override fun handleOpen(tabs: Set<TabState>, mode: BrowsingMode) {
        if (mode.isPrivate && appStore.state.isPrivateScreenLocked) {
            requestPrivateAccess()
        } else {
            openSelectedTabs(tabs, mode)
        }
    }

    override fun handlePrivateAccessVerified() {
        val selectedTabs = recentlyClosedStore.state.selectedTabs
        if (selectedTabs.isNotEmpty()) {
            openSelectedTabs(selectedTabs, BrowsingMode.Private)
        }
    }

    private fun openSelectedTabs(tabs: Set<TabState>, mode: BrowsingMode) {
        when (mode) {
            BrowsingMode.Normal -> RecentlyClosedTabs.menuOpenInNormalTab.record(NoExtras())
            BrowsingMode.Private -> RecentlyClosedTabs.menuOpenInPrivateTab.record(NoExtras())
        }
        recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.DeselectAll)
        openInNewTabs(tabs, mode) {
            navController.navigate(
                RecentlyClosedFragmentDirections.actionGlobalTabManagementFragment(
                    page =
                        when (mode) {
                            BrowsingMode.Normal -> Page.NormalTabs
                            BrowsingMode.Private -> Page.PrivateTabs
                        }
                )
            )
        }
    }

    private fun openInNewTabs(
        tabs: Collection<TabState>,
        mode: BrowsingMode,
        navigate: () -> Unit = { navController.openToBrowser() },
    ) {
        navigate()
        tabs.forEach { tab ->
            fenixBrowserUseCases.loadUrlOrSearch(
                searchTermOrURL = tab.url,
                newTab = true,
                private = mode.isPrivate,
            )
        }
        browsingModeManager.mode = mode
    }

    override fun handleSelect(tab: TabState) {
        if (recentlyClosedStore.state.selectedTabs.isEmpty()) {
            RecentlyClosedTabs.enterMultiselect.record(NoExtras())
        }
        recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.Select(tab))
    }

    override fun handleDeselect(tab: TabState) {
        if (recentlyClosedStore.state.selectedTabs.size == 1) {
            RecentlyClosedTabs.exitMultiselect.record(NoExtras())
        }
        recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.Deselect(tab))
    }

    override fun handleDelete(tab: TabState) {
        RecentlyClosedTabs.deleteTab.record(NoExtras())
        browserStore.dispatch(RecentlyClosedAction.RemoveClosedTabAction(tab))
    }

    override fun handleDelete(tabs: Set<TabState>) {
        RecentlyClosedTabs.menuDelete.record(NoExtras())
        recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.DeselectAll)
        tabs.forEach { tab ->
            browserStore.dispatch(RecentlyClosedAction.RemoveClosedTabAction(tab))
        }
    }

    override fun handleNavigateToHistory() {
        RecentlyClosedTabs.showFullHistory.record(NoExtras())
        navController.navigate(
            RecentlyClosedFragmentDirections.actionGlobalHistoryFragment(),
            NavOptions.Builder().setPopUpTo(R.id.historyFragment, true).build(),
        )
    }

    override fun handleShare(tabs: Set<TabState>) {
        RecentlyClosedTabs.menuShare.record(NoExtras())

        val shareData = tabs.map { ShareData(url = it.url, title = it.title, private = it.private) }
        shareUseCases.shareItems(
            items = shareData,
            source = ShareSource.RECENTLY_CLOSED,
            chooserActions =
                if (tabs.size == 1) {
                    listOf(
                        ShareSheetChooserAction.SEND_TO_DEVICES,
                        ShareSheetChooserAction.QR_CODE,
                    )
                } else {
                    listOf(ShareSheetChooserAction.SEND_TO_DEVICES)
                },
            navigateToShareFragment = {
                navController.navigate(
                    RecentlyClosedFragmentDirections.actionGlobalShareFragment(data = shareData.toTypedArray())
                )
            },
        )
    }

    /**
     * Handles the restoration of a recently closed tab.
     *
     * If the current browsing mode is Normal, the tab is restored using [TabsUseCases.restore] and deleted from the
     * storage. The browser is then opened to this restored tab.
     *
     * If the current browsing mode is Private, then a new tab is opened in the current browsing mode using [handleOpen]
     * and it is not deleted from the storage. The new tab is not restored from the disk.
     *
     * @param item The [TabState] of the tab to restore.
     */
    override fun handleRestore(item: TabState) {
        lifecycleScope.launch {
            RecentlyClosedTabs.openTab.record(NoExtras())
            if (!browsingModeManager.mode.isPrivate) {
                tabsUseCases.restore(item, recentlyClosedTabsStorage.engineStateStorage())
                browserStore.dispatch(RecentlyClosedAction.RemoveClosedTabAction(item))
                navController.openToBrowser()
            } else {
                handleOpen(item)
            }
        }
    }

    override fun handleBackPressed(): Boolean {
        return if (recentlyClosedStore.state.selectedTabs.isNotEmpty()) {
            RecentlyClosedTabs.exitMultiselect.record(NoExtras())
            recentlyClosedStore.dispatch(RecentlyClosedFragmentAction.DeselectAll)
            true
        } else {
            RecentlyClosedTabs.closed.record(NoExtras())
            false
        }
    }

    override fun handleNavigateUp() {
        if (!handleBackPressed()) {
            navController.popBackStack()
        }
    }

    override fun handleClose() {
        RecentlyClosedTabs.menuClose.record(NoExtras())
        if (!navController.popBackStack(R.id.browserFragment, false)) {
            navController.popBackStack(R.id.homeFragment, false)
        }
    }
}
