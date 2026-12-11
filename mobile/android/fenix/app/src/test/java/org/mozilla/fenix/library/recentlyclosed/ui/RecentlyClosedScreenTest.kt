/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.recentlyclosed.ui

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.browser.state.state.recover.TabState
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.browser.browsingmode.BrowsingMode
import org.mozilla.fenix.library.recentlyclosed.RecentlyClosedFragmentState
import org.mozilla.fenix.library.recentlyclosed.fakes.FakeRecentlyClosedInteractor

@RunWith(AndroidJUnit4::class)
class RecentlyClosedScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val mozilla = TabState(id = "1", url = "https://www.mozilla.org/", title = "Mozilla")
    private val mdn = TabState(id = "2", url = "https://developer.mozilla.org/", title = "MDN")
    private val interactor = FakeRecentlyClosedInteractor()

    @Test
    fun `GIVEN no recently closed tabs WHEN the recently closed screen is displayed THEN the empty message is shown`() {
        setContent(items = emptyList())

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.recently_closed_empty_message))
            .assertIsDisplayed()
        composeTestRule.onNodeWithTag(RECENTLY_CLOSED_LIST_TEST_TAG).assertDoesNotExist()
    }

    @Test
    fun `GIVEN recently closed tabs WHEN the recently closed screen is displayed THEN the list and the toolbar are shown`() {
        setContent(items = listOf(mozilla, mdn))

        composeTestRule.onNodeWithTag(RECENTLY_CLOSED_LIST_TEST_TAG).assertIsDisplayed()
        composeTestRule.onNodeWithText("Mozilla").assertIsDisplayed()
        composeTestRule.onNodeWithText("MDN").assertIsDisplayed()
        composeTestRule.onNodeWithText(testContext.getString(R.string.library_recently_closed_tabs)).assertIsDisplayed()
        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.action_bar_up_description))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.content_description_close_button))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.browser_menu_share))
            .assertDoesNotExist()
        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.content_description_menu))
            .assertDoesNotExist()
    }

    @Test
    fun `GIVEN tabs are selected WHEN the recently closed screen is displayed THEN the multi-select toolbar is shown`() {
        setContent(items = listOf(mozilla, mdn), selectedTabs = setOf(mozilla, mdn))

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.history_multi_select_title, 2))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.action_bar_up_description))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.browser_menu_share))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.content_description_menu))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.library_recently_closed_tabs))
            .assertDoesNotExist()
        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.content_description_close_button))
            .assertDoesNotExist()
    }

    @Test
    fun `WHEN the navigate up button is clicked THEN the interactor navigates up`() {
        setContent(items = listOf(mozilla))

        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.action_bar_up_description))
            .performClick()

        assertEquals(1, interactor.navigateUpCount)
    }

    @Test
    fun `WHEN the close button is clicked THEN the interactor closes the screen`() {
        setContent(items = listOf(mozilla))

        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.content_description_close_button))
            .performClick()

        assertEquals(1, interactor.closeCount)
    }

    @Test
    fun `GIVEN tabs are selected WHEN the share button is clicked THEN the selected tabs are shared`() {
        setContent(items = listOf(mozilla, mdn), selectedTabs = setOf(mozilla, mdn))

        composeTestRule.onNodeWithContentDescription(testContext.getString(R.string.browser_menu_share)).performClick()

        assertEquals(listOf(setOf(mozilla, mdn)), interactor.sharedTabs)
    }

    @Test
    fun `GIVEN tabs are selected WHEN open in new tab is clicked in the menu THEN the selected tabs are opened in normal mode`() {
        setContent(items = listOf(mozilla, mdn), selectedTabs = setOf(mdn))

        clickMenuItem(R.string.bookmark_menu_open_in_new_tab_button)

        assertEquals(listOf(setOf(mdn) to BrowsingMode.Normal), interactor.openedTabs)
    }

    @Test
    fun `GIVEN tabs are selected WHEN open in private tab is clicked in the menu THEN the selected tabs are opened in private mode`() {
        setContent(items = listOf(mozilla, mdn), selectedTabs = setOf(mdn))

        clickMenuItem(R.string.bookmark_menu_open_in_private_tab_button)

        assertEquals(listOf(setOf(mdn) to BrowsingMode.Private), interactor.openedTabs)
    }

    @Test
    fun `GIVEN tabs are selected WHEN delete is clicked in the menu THEN the selected tabs are deleted`() {
        setContent(items = listOf(mozilla, mdn), selectedTabs = setOf(mozilla))

        clickMenuItem(R.string.bookmark_menu_delete_button)

        assertEquals(listOf(setOf(mozilla)), interactor.deletedTabs)
    }

    @Test
    fun `GIVEN recently closed tabs WHEN the recently closed screen is displayed THEN the list size and item positions are exposed`() {
        setContent(items = listOf(mozilla, mdn))

        composeTestRule
            .onNodeWithTag(RECENTLY_CLOSED_LIST_TEST_TAG)
            .assert(
                SemanticsMatcher("has 2 rows and 1 column") {
                    val info = it.config.getOrNull(SemanticsProperties.CollectionInfo)
                    info?.rowCount == 2 && info.columnCount == 1
                }
            )
        composeTestRule
            .onNodeWithText("MDN")
            .assert(
                SemanticsMatcher("is at row 1") {
                    it.config.getOrNull(SemanticsProperties.CollectionItemInfo)?.rowIndex == 1
                }
            )
    }

    @Test
    fun `WHEN show full history is clicked THEN the interactor navigates to history`() {
        setContent(items = emptyList())

        composeTestRule.onNodeWithText(testContext.getString(R.string.recently_closed_show_full_history)).performClick()

        assertEquals(1, interactor.navigateToHistoryCount)
    }

    @Test
    fun `GIVEN no tabs are selected WHEN a tab is clicked THEN it is opened`() {
        setContent(items = listOf(mozilla, mdn))

        composeTestRule.onNodeWithText("Mozilla").performClick()

        assertEquals(listOf(mozilla), interactor.opened)
        assertEquals(emptyList<TabState>(), interactor.selected)
    }

    @Test
    fun `GIVEN no tabs are selected WHEN a tab is long clicked THEN it is selected`() {
        setContent(items = listOf(mozilla, mdn))

        composeTestRule.onNodeWithText("Mozilla").performTouchInput { longClick() }

        assertEquals(listOf(mozilla), interactor.selected)
    }

    @Test
    fun `GIVEN a tab is selected WHEN it is long clicked THEN it is deselected`() {
        setContent(items = listOf(mozilla, mdn), selectedTabs = setOf(mozilla))

        composeTestRule.onNodeWithText("Mozilla").performTouchInput { longClick() }

        assertEquals(listOf(mozilla), interactor.deselected)
        assertEquals(emptyList<TabState>(), interactor.selected)
        assertEquals(emptyList<TabState>(), interactor.opened)
    }

    @Test
    fun `GIVEN a tab is selected WHEN another tab is clicked THEN it is selected`() {
        setContent(items = listOf(mozilla, mdn), selectedTabs = setOf(mozilla))

        composeTestRule.onNodeWithText("MDN").performClick()

        assertEquals(listOf(mdn), interactor.selected)
        assertEquals(emptyList<TabState>(), interactor.opened)
    }

    @Test
    fun `GIVEN a tab is selected WHEN it is clicked THEN it is deselected`() {
        setContent(items = listOf(mozilla, mdn), selectedTabs = setOf(mozilla))

        composeTestRule.onNodeWithText("Mozilla").performClick()

        assertEquals(listOf(mozilla), interactor.deselected)
    }

    @Test
    fun `GIVEN a tab is selected WHEN another tab is long clicked THEN it is selected`() {
        setContent(items = listOf(mozilla, mdn), selectedTabs = setOf(mozilla))

        composeTestRule.onNodeWithText("MDN").performTouchInput { longClick() }

        assertEquals(listOf(mdn), interactor.selected)
    }

    @Test
    fun `GIVEN no tabs are selected WHEN the delete button is clicked THEN the tab is deleted`() {
        setContent(items = listOf(mozilla))

        composeTestRule.onNodeWithContentDescription(testContext.getString(R.string.history_delete_item)).performClick()

        assertEquals(listOf(mozilla), interactor.deleted)
    }

    private fun clickMenuItem(textResId: Int) {
        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.content_description_menu))
            .performClick()
        composeTestRule.onNodeWithText(testContext.getString(textResId)).performClick()
    }

    private fun setContent(items: List<TabState>, selectedTabs: Set<TabState> = emptySet()) {
        composeTestRule.setContent {
            RecentlyClosedScreen(
                state = RecentlyClosedFragmentState(items = items, selectedTabs = selectedTabs),
                interactor = interactor,
            )
        }
    }
}
