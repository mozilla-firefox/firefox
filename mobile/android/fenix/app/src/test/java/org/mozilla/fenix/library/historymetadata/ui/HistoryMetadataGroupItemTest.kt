/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.historymetadata.ui

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.concept.storage.HistoryMetadataKey
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.library.history.History
import org.mozilla.fenix.library.history.HistoryItemTimeGroup

@RunWith(AndroidJUnit4::class)
class HistoryMetadataGroupItemTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val item =
        History.Metadata(
            position = 0,
            title = "Mozilla",
            url = "https://www.mozilla.org/",
            visitedAt = 0,
            historyTimeGroup = HistoryItemTimeGroup(timestamp = 0),
            totalViewTime = 0,
            historyMetadataKey = HistoryMetadataKey("https://www.mozilla.org/", "mozilla", null),
        )
    private val deleteDescription = testContext.getString(R.string.history_delete_item)

    @Test
    fun `GIVEN selection mode is off WHEN history item is displayed THEN the title and url are shown without a selected state`() {
        setContent(item = item)

        composeTestRule.onNodeWithText("Mozilla", useUnmergedTree = true).assertIsDisplayed()
        composeTestRule.onNodeWithText("https://www.mozilla.org/", useUnmergedTree = true).assertIsDisplayed()
        composeTestRule.onNodeWithContentDescription(deleteDescription).assertIsDisplayed()
        composeTestRule.onNodeWithText("Mozilla").assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.Selected))
    }

    @Test
    fun `GIVEN a percent encoded url WHEN history item is displayed THEN the url is shown decoded`() {
        setContent(item = item.copy(url = "https://mozilla.org/%D1%82%D0%B5%D1%81%D1%82%20file"))

        composeTestRule.onNodeWithText("https://mozilla.org/тест%20file", useUnmergedTree = true).assertIsDisplayed()
    }

    @Test
    fun `GIVEN selection mode is off WHEN the delete button is clicked THEN onDeleteClick is invoked`() {
        var deleteClicks = 0
        setContent(item = item, onDeleteClick = { deleteClicks++ })

        composeTestRule.onNodeWithContentDescription(deleteDescription).assertIsDisplayed()
        composeTestRule.onNodeWithContentDescription(deleteDescription).performClick()

        assertEquals(1, deleteClicks)
    }

    @Test
    fun `GIVEN selection mode is on and the item is not selected WHEN history item is displayed THEN it is not selected and the delete button is hidden`() {
        setContent(item = item, isInSelectionMode = true)

        composeTestRule.onNodeWithText("Mozilla").assertIsNotSelected()
        composeTestRule.onNodeWithContentDescription(deleteDescription).assertDoesNotExist()
    }

    @Test
    fun `GIVEN selection mode is on and the item is selected WHEN history item is displayed THEN it is selected and the delete button is hidden`() {
        setContent(item = item.copy(selected = true), isInSelectionMode = true)

        composeTestRule.onNodeWithText("Mozilla").assertIsSelected()
        composeTestRule.onNodeWithContentDescription(deleteDescription).assertDoesNotExist()
    }

    @Test
    fun `WHEN the item is clicked THEN onClick is invoked`() {
        var clicks = 0
        setContent(item = item, onClick = { clicks++ })

        composeTestRule.onNodeWithText("Mozilla").performClick()

        assertEquals(1, clicks)
    }

    @Test
    fun `WHEN the item is long clicked THEN onLongClick is invoked`() {
        var longClicks = 0
        setContent(item = item, onLongClick = { longClicks++ })

        composeTestRule.onNodeWithText("Mozilla").performTouchInput { longClick() }

        assertEquals(1, longClicks)
    }

    private fun setContent(
        item: History.Metadata,
        isInSelectionMode: Boolean = false,
        onClick: () -> Unit = {},
        onLongClick: () -> Unit = {},
        onDeleteClick: () -> Unit = {},
    ) {
        composeTestRule.setContent {
            HistoryMetadataGroupItem(
                item = item,
                isInSelectionMode = isInSelectionMode,
                onClick = onClick,
                onLongClick = onLongClick,
                onDeleteClick = onDeleteClick,
            )
        }
    }
}
