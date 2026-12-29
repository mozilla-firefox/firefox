/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.session.ui

import android.view.View
import android.view.ViewGroup
import android.widget.PopupWindow
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.compose.ui.unit.dp
import androidx.lifecycle.findViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.savedstate.findViewTreeSavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import mozilla.components.browser.state.selector.privateTabs
import mozilla.components.browser.state.state.BrowserState
import org.mozilla.focus.Components
import org.mozilla.focus.GleanMetrics.TabCount
import org.mozilla.focus.ext.beautifyUrl
import org.mozilla.focus.state.AppAction
import org.mozilla.focus.ui.theme.FocusTheme

private val PopupEndMargin = 40.dp

/**
 * A [PopupWindow] that displays a list of open tabs, allowing the user to switch between, close, or create new browser
 * sessions.
 *
 * @param anchor The [View] providing the context of the pop-up's content.
 * @param components The app's [Components] instance used to access state, use cases, and dispatch actions.
 */
class TabsPopup(
    anchor: View,
    private val components: Components,
) : PopupWindow() {

    init {
        val state = components.store.state.toTabsPopupUiState()
        contentView =
            ComposeView(anchor.context).apply {
                id = View.generateViewId()
                setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnDetachedFromWindow)
                setOnClickListener { dismiss() }
                setContent {
                    FocusTheme {
                        TabsPopupContent(
                            state = state,
                            onAddNewTabClick = { addNewTab() },
                            onTabClick = { selectSession(it) },
                            onCloseTabClick = { closeSession(it) },
                            onCloseOtherTabsClick = { closeOtherSessions() },
                            modifier = Modifier.padding(end = PopupEndMargin),
                        )
                    }
                }
            }
        isFocusable = true
        width = ViewGroup.LayoutParams.WRAP_CONTENT
        height = ViewGroup.LayoutParams.WRAP_CONTENT
        animationStyle = 0
    }

    override fun showAsDropDown(anchor: View, xoff: Int, yoff: Int, gravity: Int) {
        super.showAsDropDown(anchor, xoff, yoff, gravity)
        // Compose looks the owners up from the window's root, which the pop-up creates when shown and attaches later.
        contentView.rootView.apply {
            setViewTreeLifecycleOwner(anchor.findViewTreeLifecycleOwner())
            setViewTreeSavedStateRegistryOwner(anchor.findViewTreeSavedStateRegistryOwner())
        }
    }

    override fun dismiss() {
        if (!isShowing) {
            return
        }
        super.dismiss()
        val openedTabs = components.store.state.tabs.size
        TabCount.sessionListClosed.record(TabCount.SessionListClosedExtra(openedTabs))

        components.appStore.dispatch(AppAction.HideTabs)
    }

    internal fun selectSession(tabId: String) {
        components.tabsUseCases.selectTab.invoke(tabId)
        val openedTabs = components.store.state.tabs.size
        TabCount.sessionListItemTapped.record(TabCount.SessionListItemTappedExtra(openedTabs))
        dismiss()
    }

    internal fun closeSession(tabId: String) {
        components.tabsUseCases.removeTab.invoke(tabId, selectParentIfExists = false)
        val openedTabs = components.store.state.tabs.size
        TabCount.sessionListItemTapped.record(TabCount.SessionListItemTappedExtra(openedTabs))
        dismiss()
    }

    internal fun closeOtherSessions() {
        val openedTabsIDs = components.store.state.tabs.map { it.id }
        val tabsToDelete = openedTabsIDs.filter { it != components.store.state.selectedTabId }
        components.tabsUseCases.removeTabs.invoke(tabsToDelete)
        TabCount.sessionCloseOthersTapped.record(TabCount.SessionCloseOthersTappedExtra(tabsToDelete.size))
        dismiss()
    }

    internal fun addNewTab() {
        val openedTabs = components.store.state.tabs.size

        val tabId = components.tabsUseCases.addTab(url = "", private = true)

        components.appStore.dispatch(AppAction.EditAction(tabId))

        TabCount.sessionAddNewTabTapped.record(TabCount.SessionAddNewTabTappedExtra(openedTabs))
        dismiss()
    }
}

/** The private tabs of this state, titled with their URL when they have no title, and the selected tab. */
internal fun BrowserState.toTabsPopupUiState() =
    TabsPopupUiState(
        tabs =
            privateTabs.map { tab ->
                TabsPopupItem(id = tab.id, title = tab.content.title.ifEmpty { tab.content.url.beautifyUrl() })
            },
        selectedTabId = selectedTabId,
    )
