/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.historymetadata.ui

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
import mozilla.components.concept.storage.HistoryMetadataKey
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.library.history.History
import org.mozilla.fenix.library.history.HistoryItemTimeGroup
import org.mozilla.fenix.library.history.PendingDeletionHistory
import org.mozilla.fenix.library.history.toPendingDeletionHistory
import org.mozilla.fenix.library.historymetadata.HistoryMetadataGroupFragmentState
import org.mozilla.fenix.library.historymetadata.fakes.FakeHistoryMetadataGroupInteractor

@RunWith(AndroidJUnit4::class)
class HistoryMetadataGroupScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val mozilla = metadata(visitedAt = 1, url = "https://www.mozilla.org/", title = "Mozilla")
    private val mdn = metadata(visitedAt = 2, url = "https://developer.mozilla.org/", title = "MDN")
    private val interactor = FakeHistoryMetadataGroupInteractor()

    @Test
    fun `GIVEN no history items WHEN the history search group screen is displayed THEN the empty message is shown`() {
        setContent(items = emptyList())

        composeTestRule.onNodeWithText(testContext.getString(R.string.history_empty_message)).assertIsDisplayed()
        composeTestRule.onNodeWithTag(HISTORY_METADATA_GROUP_LIST_TEST_TAG).assertDoesNotExist()
    }

    @Test
    fun `GIVEN history items WHEN the history search group screen is displayed THEN the list is shown`() {
        setContent(items = listOf(mozilla, mdn))

        composeTestRule.onNodeWithTag(HISTORY_METADATA_GROUP_LIST_TEST_TAG).assertIsDisplayed()
        composeTestRule.onNodeWithText("Mozilla").assertIsDisplayed()
        composeTestRule.onNodeWithText("MDN").assertIsDisplayed()
    }

    @Test
    fun `GIVEN history items WHEN the history search group screen is displayed THEN the list size and item positions are exposed`() {
        setContent(items = listOf(mozilla, mdn))

        composeTestRule
            .onNodeWithTag(HISTORY_METADATA_GROUP_LIST_TEST_TAG)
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
    fun `GIVEN an item pending deletion WHEN the history search group screen is displayed THEN only the visible items are counted`() {
        setContent(items = listOf(mozilla, mdn), pendingDeletionItems = setOf(mozilla.toPendingDeletionHistory()))

        composeTestRule
            .onNodeWithTag(HISTORY_METADATA_GROUP_LIST_TEST_TAG)
            .assert(
                SemanticsMatcher("has 1 row") {
                    it.config.getOrNull(SemanticsProperties.CollectionInfo)?.rowCount == 1
                }
            )
        composeTestRule
            .onNodeWithText("MDN")
            .assert(
                SemanticsMatcher("is at row 0") {
                    it.config.getOrNull(SemanticsProperties.CollectionItemInfo)?.rowIndex == 0
                }
            )
    }

    @Test
    fun `GIVEN an item pending deletion WHEN the history search group screen is displayed THEN it is hidden`() {
        setContent(items = listOf(mozilla, mdn), pendingDeletionItems = setOf(mozilla.toPendingDeletionHistory()))

        composeTestRule.onNodeWithText("Mozilla").assertDoesNotExist()
        composeTestRule.onNodeWithText("MDN").assertIsDisplayed()
    }

    @Test
    fun `GIVEN all items pending deletion WHEN the history search group screen is displayed THEN the empty message is shown`() {
        setContent(
            items = listOf(mozilla, mdn),
            pendingDeletionItems = setOf(mozilla.toPendingDeletionHistory(), mdn.toPendingDeletionHistory()),
        )

        composeTestRule.onNodeWithText(testContext.getString(R.string.history_empty_message)).assertIsDisplayed()
        composeTestRule.onNodeWithTag(HISTORY_METADATA_GROUP_LIST_TEST_TAG).assertDoesNotExist()
    }

    @Test
    fun `GIVEN no items are selected WHEN an item is clicked THEN it is opened`() {
        setContent(items = listOf(mozilla, mdn))

        composeTestRule.onNodeWithText("Mozilla").performClick()

        assertEquals(listOf(mozilla), interactor.opened)
        assertEquals(emptyList<History.Metadata>(), interactor.selected)
    }

    @Test
    fun `GIVEN no items are selected WHEN an item is long clicked THEN it is selected`() {
        setContent(items = listOf(mozilla, mdn))

        composeTestRule.onNodeWithText("Mozilla").performTouchInput { longClick() }

        assertEquals(listOf(mozilla), interactor.selected)
    }

    @Test
    fun `GIVEN an item is selected WHEN it is long clicked THEN it is deselected`() {
        val selectedMozilla = mozilla.copy(selected = true)
        setContent(items = listOf(selectedMozilla, mdn))

        composeTestRule.onNodeWithText("Mozilla").performTouchInput { longClick() }

        assertEquals(listOf(selectedMozilla), interactor.deselected)
        assertEquals(emptyList<History.Metadata>(), interactor.selected)
        assertEquals(emptyList<History.Metadata>(), interactor.opened)
    }

    @Test
    fun `GIVEN an item is selected WHEN another item is clicked THEN it is selected`() {
        setContent(items = listOf(mozilla.copy(selected = true), mdn))

        composeTestRule.onNodeWithText("MDN").performClick()

        assertEquals(listOf(mdn), interactor.selected)
        assertEquals(emptyList<History.Metadata>(), interactor.opened)
    }

    @Test
    fun `GIVEN an item is selected WHEN it is clicked THEN it is deselected`() {
        val selectedMozilla = mozilla.copy(selected = true)
        setContent(items = listOf(selectedMozilla, mdn))

        composeTestRule.onNodeWithText("Mozilla").performClick()

        assertEquals(listOf(selectedMozilla), interactor.deselected)
    }

    @Test
    fun `GIVEN an item is selected WHEN another item is long clicked THEN it is selected`() {
        setContent(items = listOf(mozilla.copy(selected = true), mdn))

        composeTestRule.onNodeWithText("MDN").performTouchInput { longClick() }

        assertEquals(listOf(mdn), interactor.selected)
    }

    @Test
    fun `GIVEN no items are selected WHEN the delete button is clicked THEN the item is deleted`() {
        setContent(items = listOf(mozilla))

        composeTestRule.onNodeWithContentDescription(testContext.getString(R.string.history_delete_item)).performClick()

        assertEquals(listOf(setOf(mozilla)), interactor.deleted)
    }

    private fun setContent(
        items: List<History.Metadata>,
        pendingDeletionItems: Set<PendingDeletionHistory> = emptySet(),
    ) {
        composeTestRule.setContent {
            HistoryMetadataGroupScreen(
                state = HistoryMetadataGroupFragmentState(items = items, pendingDeletionItems = pendingDeletionItems),
                interactor = interactor,
            )
        }
    }

    private fun metadata(visitedAt: Long, url: String, title: String) =
        History.Metadata(
            position = visitedAt.toInt(),
            title = title,
            url = url,
            visitedAt = visitedAt,
            historyTimeGroup = HistoryItemTimeGroup(timestamp = 0),
            totalViewTime = 0,
            historyMetadataKey = HistoryMetadataKey(url, "mozilla", null),
        )
}
