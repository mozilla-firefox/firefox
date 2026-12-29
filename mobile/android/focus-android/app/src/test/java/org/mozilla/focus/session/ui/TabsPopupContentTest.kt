/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.session.ui

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.filter
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onChildren
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.session.ui.TabsPopupTestTags as Tags
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class TabsPopupContentTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val tabs =
        listOf(
            TabsPopupItem(id = "1", title = "Mozilla"),
            TabsPopupItem(id = "2", title = "Wikipedia"),
            TabsPopupItem(id = "3", title = "example.com/path"),
        )
    private var addNewTabClicks = 0
    private val clickedTabs = mutableListOf<String>()
    private val closedTabs = mutableListOf<String>()
    private var closeOtherTabsClicks = 0

    private fun setContent(state: TabsPopupUiState) {
        composeTestRule.setContent {
            FocusTheme {
                TabsPopupContent(
                    state = state,
                    onAddNewTabClick = { addNewTabClicks++ },
                    onTabClick = { clickedTabs.add(it) },
                    onCloseTabClick = { closedTabs.add(it) },
                    onCloseOtherTabsClick = { closeOtherTabsClicks++ },
                )
            }
        }
    }

    private fun assertRowTexts(vararg texts: String) {
        val rows = composeTestRule.onAllNodesWithTag(Tags.SESSION_ITEM)
        rows.assertCountEquals(texts.size)
        texts.forEachIndexed { index, text ->
            rows[index].onChildren().filter(hasText(text)).assertCountEquals(1)
        }
    }

    @Test
    fun `rows are the add new tab action, the tabs in order, then the close other tabs action`() {
        setContent(TabsPopupUiState(tabs = tabs, selectedTabId = "2"))

        assertRowTexts(
            testContext.getString(R.string.tabs_tray_action_add_new_tab),
            "Mozilla",
            "Wikipedia",
            "example.com/path",
            testContext.getString(R.string.tabs_tray_action_erase_other),
        )
    }

    @Test
    fun `close other tabs is shown with a single tab`() {
        setContent(TabsPopupUiState(tabs = tabs.take(1), selectedTabId = "1"))

        assertRowTexts(
            testContext.getString(R.string.tabs_tray_action_add_new_tab),
            "Mozilla",
            testContext.getString(R.string.tabs_tray_action_erase_other),
        )
        composeTestRule.onNodeWithTag(Tags.CLOSE_OTHER_TABS).assertIsDisplayed()
    }

    @Test
    fun `only the selected tab is marked as selected for accessibility services`() {
        setContent(TabsPopupUiState(tabs = tabs, selectedTabId = "2"))
        val titles = composeTestRule.onAllNodesWithTag(Tags.SESSION_TITLE)

        titles[0].assertIsNotSelected()
        titles[1].assertIsSelected()
        titles[2].assertIsNotSelected()
        (0 until tabs.size).forEach {
            titles[it].assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab))
        }
    }

    @Test
    fun `each tab has a close button`() {
        setContent(TabsPopupUiState(tabs = tabs, selectedTabId = "1"))

        val closeButtons = composeTestRule.onAllNodesWithTag(Tags.CLOSE_BUTTON)
        closeButtons.assertCountEquals(tabs.size)
        closeButtons[0].assertContentDescriptionEquals(testContext.getString(R.string.close_tab))
    }

    @Test
    fun `clicking a tab reports its ID`() {
        setContent(TabsPopupUiState(tabs = tabs, selectedTabId = "1"))

        composeTestRule.onAllNodesWithTag(Tags.SESSION_TITLE)[2].performClick()

        assertEquals(listOf("3"), clickedTabs)
        assertEquals(emptyList<String>(), closedTabs)
    }

    @Test
    fun `clicking a close button reports its tab ID`() {
        setContent(TabsPopupUiState(tabs = tabs, selectedTabId = "1"))

        composeTestRule.onAllNodesWithTag(Tags.CLOSE_BUTTON)[1].performClick()

        assertEquals(listOf("2"), closedTabs)
        assertEquals(emptyList<String>(), clickedTabs)
    }

    @Test
    fun `clicking the action rows reports them`() {
        setContent(TabsPopupUiState(tabs = tabs, selectedTabId = "1"))

        composeTestRule.onNodeWithTag(Tags.ADD_NEW_TAB).performClick()
        composeTestRule.onNodeWithTag(Tags.CLOSE_OTHER_TABS).performClick()

        assertEquals(1, addNewTabClicks)
        assertEquals(1, closeOtherTabsClicks)
    }
}
