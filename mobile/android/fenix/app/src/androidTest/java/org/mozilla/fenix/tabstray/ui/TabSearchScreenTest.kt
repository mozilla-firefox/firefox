/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
package org.mozilla.fenix.tabstray.ui

import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.tabstray.TabsTrayTestTag
import org.mozilla.fenix.tabstray.TabsTrayTestTag.TAB_SEARCH_BACK_BUTTON
import org.mozilla.fenix.tabstray.data.createTab
import org.mozilla.fenix.tabstray.redux.middleware.TabSearchNavigationMiddleware
import org.mozilla.fenix.tabstray.redux.state.TabSearchState
import org.mozilla.fenix.tabstray.redux.state.TabsTrayState
import org.mozilla.fenix.tabstray.redux.store.TabsTrayStore
import org.mozilla.fenix.tabstray.ui.tabsearch.TabSearchScreen

@RunWith(AndroidJUnit4::class)
class TabSearchScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    var store = TabsTrayStore()

    @Test
    fun tabSearchResultClickedTest() {
        var tabSearchInvoked = false

        store =
            TabsTrayStore(
                middlewares =
                    listOf(TabSearchNavigationMiddleware(onSearchResultClicked = { tabSearchInvoked = true })),
                initialState =
                    TabsTrayState(
                        tabSearchState =
                            TabSearchState(
                                query = "mozilla",
                                searchResults = listOf(createTab(url = "www.mozilla.com", id = "1")),
                            )
                    ),
            )

        setContent()

        composeTestRule.onNodeWithTag(TabsTrayTestTag.TAB_ITEM_ROOT).performClick()

        assertTrue(tabSearchInvoked)
    }

    @Test
    fun spammingBackButtonDoesNotCrashTest() {
        setContent()

        composeTestRule.onNodeWithTag(TAB_SEARCH_BACK_BUTTON).performClick()
        composeTestRule.onNodeWithTag(TAB_SEARCH_BACK_BUTTON).performClick()
        composeTestRule.onNodeWithTag(TAB_SEARCH_BACK_BUTTON).performClick()
        composeTestRule.onNodeWithTag(TAB_SEARCH_BACK_BUTTON).performClick()
        composeTestRule.onNodeWithTag(TAB_SEARCH_BACK_BUTTON).performClick()

        assertTrue(store.state.backStack.isNotEmpty())
    }

    @Test
    fun normalTabsSearchShowsNormalPlaceholderTest() {
        setContent()

        composeTestRule.onNodeWithText(context.getString(R.string.tab_manager_search_bar_placeholder)).assertExists()
        composeTestRule
            .onNodeWithText(context.getString(R.string.tab_manager_search_bar_placeholder_private))
            .assertDoesNotExist()
    }

    @Test
    fun privateTabsSearchShowsPrivatePlaceholderTest() {
        store = TabsTrayStore(initialState = TabsTrayState(tabSearchState = TabSearchState(isPrivate = true)))

        setContent()

        composeTestRule
            .onNodeWithText(context.getString(R.string.tab_manager_search_bar_placeholder_private))
            .assertExists()
        composeTestRule
            .onNodeWithText(context.getString(R.string.tab_manager_search_bar_placeholder))
            .assertDoesNotExist()
    }

    private fun setContent() {
        composeTestRule.setContent {
            val state by store.stateFlow.collectAsState()

            TabSearchScreen(
                state = state.tabSearchState,
                onAction = store::dispatch,
            )
        }
    }
}
