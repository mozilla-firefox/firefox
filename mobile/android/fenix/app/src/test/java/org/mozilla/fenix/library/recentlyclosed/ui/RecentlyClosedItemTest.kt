/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.recentlyclosed.ui

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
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

@RunWith(AndroidJUnit4::class)
class RecentlyClosedItemTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val tab = TabState(id = "1", url = "https://www.mozilla.org/", title = "Mozilla")
    private val deleteDescription = testContext.getString(R.string.history_delete_item)

    @Test
    fun `GIVEN a tab with a title and selection mode is off WHEN recent tab item is displayed THEN the title and url are shown without a selected state`() {
        setContent(tab = tab)

        composeTestRule.onNodeWithText("Mozilla", useUnmergedTree = true).assertIsDisplayed()
        composeTestRule.onNodeWithText("https://www.mozilla.org/", useUnmergedTree = true).assertIsDisplayed()
        composeTestRule.onNodeWithContentDescription(deleteDescription).assertIsDisplayed()
        composeTestRule.onNodeWithText("Mozilla").assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.Selected))
    }

    @Test
    fun `GIVEN a tab without a title WHEN recent tab item is displayed THEN the url is used as the label`() {
        setContent(tab = tab.copy(title = ""))

        composeTestRule.onAllNodesWithText("https://www.mozilla.org/", useUnmergedTree = true).assertCountEquals(2)
    }

    @Test
    fun `GIVEN selection mode is off WHEN the delete button is clicked THEN onDeleteClick is invoked`() {
        var deleteClicks = 0
        setContent(tab = tab, onDeleteClick = { deleteClicks++ })

        composeTestRule.onNodeWithContentDescription(deleteDescription).assertIsDisplayed()
        composeTestRule.onNodeWithContentDescription(deleteDescription).performClick()

        assertEquals(1, deleteClicks)
    }

    @Test
    fun `GIVEN selection mode is on and the tab is not selected WHEN recent tab item is displayed THEN it is not selected and the delete button is hidden`() {
        setContent(tab = tab, isSelected = false, isInSelectionMode = true)

        composeTestRule.onNodeWithText("Mozilla").assertIsNotSelected()
        composeTestRule.onNodeWithContentDescription(deleteDescription).assertDoesNotExist()
    }

    @Test
    fun `GIVEN selection mode is on and the tab is selected WHEN recent tab item is displayed THEN it is selected and the delete button is hidden`() {
        setContent(tab = tab, isSelected = true, isInSelectionMode = true)

        composeTestRule.onNodeWithText("Mozilla").assertIsSelected()
        composeTestRule.onNodeWithContentDescription(deleteDescription).assertDoesNotExist()
    }

    @Test
    fun `WHEN the item is clicked THEN onClick is invoked`() {
        var clicks = 0
        setContent(tab = tab, onClick = { clicks++ })

        composeTestRule.onNodeWithText("Mozilla").performClick()

        assertEquals(1, clicks)
    }

    @Test
    fun `WHEN the item is long clicked THEN onLongClick is invoked`() {
        var longClicks = 0
        setContent(tab = tab, onLongClick = { longClicks++ })

        composeTestRule.onNodeWithText("Mozilla").performTouchInput { longClick() }

        assertEquals(1, longClicks)
    }

    private fun setContent(
        tab: TabState,
        isSelected: Boolean = false,
        isInSelectionMode: Boolean = false,
        onClick: () -> Unit = {},
        onLongClick: () -> Unit = {},
        onDeleteClick: () -> Unit = {},
    ) {
        composeTestRule.setContent {
            RecentlyClosedItem(
                tab = tab,
                isSelected = isSelected,
                isInSelectionMode = isInSelectionMode,
                onClick = onClick,
                onLongClick = onLongClick,
                onDeleteClick = onDeleteClick,
            )
        }
    }
}
