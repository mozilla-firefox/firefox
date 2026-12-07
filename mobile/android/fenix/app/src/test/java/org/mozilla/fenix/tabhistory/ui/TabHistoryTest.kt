/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabhistory.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.tabhistory.TabHistoryItem
import org.mozilla.fenix.tabhistory.fakes.FakeTabHistoryInteractor

@RunWith(AndroidJUnit4::class)
class TabHistoryTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val mozilla =
        TabHistoryItem(title = "Mozilla", url = "https://www.mozilla.org", index = 0, isSelected = false)
    private val example = TabHistoryItem(title = "Example", url = "https://example.com", index = 1, isSelected = true)
    private val interactor = FakeTabHistoryInteractor()

    @Test
    fun `WHEN the tab history sheet is displayed THEN the title and URL of every history item are shown and only the current history item is selected`() {
        setContent(items = listOf(mozilla, example))

        composeTestRule.onNodeWithText("Mozilla").assertIsDisplayed()
        composeTestRule.onNodeWithText("https://www.mozilla.org").assertIsDisplayed()
        composeTestRule.onNodeWithText("Example").assertIsDisplayed()
        composeTestRule.onNodeWithText("https://example.com").assertIsDisplayed()
        composeTestRule.onNodeWithText("Mozilla").assertIsNotSelected()
        composeTestRule.onNodeWithText("Example").assertIsSelected()
    }

    @Test
    fun `GIVEN a URL with encoded characters WHEN its history item is displayed THEN the URL is shown decoded`() {
        setContent(
            items =
                listOf(
                    TabHistoryItem(
                        title = "Firefox",
                        url = "https://mozilla.org/%D1%82%D0%B5%D1%81%D1%82%20a",
                        index = 0,
                        isSelected = true,
                    )
                )
        )

        composeTestRule.onNodeWithText("https://mozilla.org/тест%20a").assertIsDisplayed()
    }

    @Test
    fun `WHEN a history item is clicked THEN the tab goes to that history item`() {
        setContent(items = listOf(mozilla, example))

        composeTestRule.onNodeWithText("Mozilla").performClick()

        assertEquals(listOf(mozilla), interactor.visited)
    }

    @Test
    fun `GIVEN a history longer than the sheet WHEN the tab history sheet is displayed THEN the current history item is scrolled into view`() {
        composeTestRule.setContent { BoundedSheet(items = longHistory(selectedIndex = CURRENT_INDEX)) }

        composeTestRule.onNodeWithText("Page $CURRENT_INDEX").assertIsDisplayed()
    }

    @Test
    fun `GIVEN the history arrives after an empty initial state WHEN the tab history sheet is displayed THEN the current history item is scrolled into view`() {
        val items = mutableStateOf<List<TabHistoryItem>>(emptyList())
        composeTestRule.setContent { BoundedSheet(items = items.value) }

        composeTestRule.runOnIdle { items.value = longHistory(selectedIndex = CURRENT_INDEX) }

        composeTestRule.onNodeWithText("Page $CURRENT_INDEX").assertIsDisplayed()
    }

    @Test
    fun `GIVEN the current history item changes after the tab history sheet is displayed THEN the new current history item is scrolled into view`() {
        val items = mutableStateOf(longHistory(selectedIndex = 0))
        composeTestRule.setContent { BoundedSheet(items = items.value) }
        composeTestRule.onNodeWithText("Page $CURRENT_INDEX").assertDoesNotExist()

        composeTestRule.runOnIdle { items.value = longHistory(selectedIndex = CURRENT_INDEX) }

        composeTestRule.onNodeWithText("Page $CURRENT_INDEX").assertIsDisplayed()
    }

    @Test
    fun `GIVEN the newest history item is current WHEN the tab history sheet gets shorter THEN the current history item stays in view`() {
        val height = mutableStateOf(SHEET_HEIGHT)
        composeTestRule.setContent {
            BoundedSheet(items = longHistory(selectedIndex = HISTORY_SIZE - 1), height = height.value)
        }
        composeTestRule.onNodeWithText("Page ${HISTORY_SIZE - 1}").assertIsDisplayed()

        composeTestRule.runOnIdle { height.value = SHORT_SHEET_HEIGHT }

        composeTestRule.onNodeWithText("Page ${HISTORY_SIZE - 1}").assertIsDisplayed()
    }

    @Composable
    private fun BoundedSheet(items: List<TabHistoryItem>, height: Dp = SHEET_HEIGHT) {
        Box(modifier = Modifier.height(height)) {
            TabHistory(items = items, interactor = interactor, onRequestDismiss = {})
        }
    }

    private fun longHistory(selectedIndex: Int) =
        List(HISTORY_SIZE) { index ->
            TabHistoryItem(
                title = "Page $index",
                url = "https://example.com/$index",
                index = index,
                isSelected = index == selectedIndex,
            )
        }

    private fun setContent(items: List<TabHistoryItem>) {
        composeTestRule.setContent {
            TabHistory(items = items, interactor = interactor, onRequestDismiss = {})
        }
    }

    private companion object {
        const val HISTORY_SIZE = 30
        const val CURRENT_INDEX = 15
        val SHEET_HEIGHT = 300.dp
        val SHORT_SHEET_HEIGHT = 150.dp
    }
}
