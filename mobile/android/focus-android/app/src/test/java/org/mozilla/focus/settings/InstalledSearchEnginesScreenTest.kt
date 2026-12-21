/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.core.graphics.createBitmap
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.settings.InstalledSearchEnginesTestTags as Tags
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class InstalledSearchEnginesScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val engines =
        listOf("Google", "Bing", "DuckDuckGo").map {
            SearchEngineItem(id = it.lowercase(), name = it, icon = createBitmap(24, 24).asImageBitmap())
        }

    private val engineClicks = mutableListOf<String>()
    private var addEngineClicks = 0
    private var removeClicks = 0
    private var restoreDefaultsClicks = 0

    private fun setScreen(selectedEngineId: String? = "bing") {
        composeTestRule.setContent {
            FocusTheme {
                InstalledSearchEnginesScreen(
                    state = InstalledSearchEnginesUiState(engines = engines, selectedEngineId = selectedEngineId),
                    onEngineClick = { engineClicks.add(it) },
                    onAddEngineClick = { addEngineClicks++ },
                )
            }
        }
    }

    private fun setMenu(canRestoreDefaults: Boolean) {
        composeTestRule.setContent {
            FocusTheme {
                InstalledSearchEnginesMenu(
                    canRestoreDefaults = canRestoreDefaults,
                    onRemoveClick = { removeClicks++ },
                    onRestoreDefaultsClick = { restoreDefaultsClicks++ },
                )
            }
        }
    }

    private fun engineRow(name: String) = composeTestRule.onNode(hasTestTag(Tags.ENGINE_ROW) and hasText(name))

    @Test
    fun `header is shown`() {
        setScreen()

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preference_select_preferred_engine))
            .assertIsDisplayed()
    }

    @Test
    fun `a row is shown for every search engine`() {
        setScreen()

        composeTestRule.onAllNodesWithTag(Tags.ENGINE_ROW).assertCountEquals(engines.size)
        engines.forEach { engineRow(it.name).assertIsDisplayed() }
    }

    @Test
    fun `only the selected search engine row is selected`() {
        setScreen(selectedEngineId = "bing")

        engineRow("Bing").assertIsSelected()
        engineRow("Google").assertIsNotSelected()
        engineRow("DuckDuckGo").assertIsNotSelected()
    }

    @Test
    fun `no row is selected without a selected search engine`() {
        setScreen(selectedEngineId = null)

        engines.forEach { engineRow(it.name).assertIsNotSelected() }
    }

    @Test
    fun `clicking a search engine row reports its id`() {
        setScreen()

        engineRow("DuckDuckGo").performClick()

        assertEquals(listOf("duckduckgo"), engineClicks)
    }

    @Test
    fun `clicking the add row reports the click`() {
        setScreen()

        composeTestRule
            .onNodeWithTag(Tags.ADD_ENGINE)
            .assertIsDisplayed()
            .assert(hasText(testContext.getString(R.string.preference_search_add3)))
            .performClick()

        assertEquals(1, addEngineClicks)
        assertEquals(emptyList<String>(), engineClicks)
    }

    @Test
    fun `overflow menu shows its items`() {
        setMenu(canRestoreDefaults = true)

        composeTestRule.onNodeWithTag(Tags.OVERFLOW_MENU).performClick()

        composeTestRule
            .onNodeWithTag(Tags.REMOVE)
            .assertIsDisplayed()
            .assert(hasText(testContext.getString(R.string.preference_search_remove)))
        composeTestRule
            .onNodeWithTag(Tags.RESTORE_DEFAULTS)
            .assertIsDisplayed()
            .assert(hasText(testContext.getString(R.string.preference_search_restore)))
    }

    @Test
    fun `restore defaults is disabled when only default search engines are installed`() {
        setMenu(canRestoreDefaults = false)

        composeTestRule.onNodeWithTag(Tags.OVERFLOW_MENU).performClick()
        composeTestRule.onNodeWithTag(Tags.RESTORE_DEFAULTS).assertIsNotEnabled().performClick()

        assertEquals(0, restoreDefaultsClicks)
    }

    @Test
    fun `clicking restore defaults closes the menu and reports the click`() {
        setMenu(canRestoreDefaults = true)

        composeTestRule.onNodeWithTag(Tags.OVERFLOW_MENU).performClick()
        composeTestRule.onNodeWithTag(Tags.RESTORE_DEFAULTS).assertIsEnabled().performClick()

        assertEquals(1, restoreDefaultsClicks)
        composeTestRule.onNodeWithTag(Tags.RESTORE_DEFAULTS).assertDoesNotExist()
    }

    @Test
    fun `clicking remove closes the menu and reports the click`() {
        setMenu(canRestoreDefaults = false)

        composeTestRule.onNodeWithTag(Tags.OVERFLOW_MENU).performClick()
        composeTestRule.onNodeWithTag(Tags.REMOVE).assertIsEnabled().performClick()

        assertEquals(1, removeClicks)
        assertEquals(0, restoreDefaultsClicks)
        composeTestRule.onNodeWithTag(Tags.REMOVE).assertDoesNotExist()
    }
}
