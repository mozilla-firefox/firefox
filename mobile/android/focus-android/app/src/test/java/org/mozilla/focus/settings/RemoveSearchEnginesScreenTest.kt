/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.core.graphics.createBitmap
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.settings.RemoveSearchEnginesTestTags as Tags
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class RemoveSearchEnginesScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val engines =
        listOf("Google", "Bing", "DuckDuckGo").map {
            SearchEngineItem(id = it.lowercase(), name = it, icon = createBitmap(24, 24).asImageBitmap())
        }

    private val checkedChanges = mutableListOf<Pair<String, Boolean>>()
    private var deleteClicks = 0

    private fun setScreen(checkedEngineIds: Set<String> = emptySet(), defaultEngineId: String? = "google") {
        composeTestRule.setContent {
            FocusTheme {
                RemoveSearchEnginesScreen(
                    state =
                        RemoveSearchEnginesUiState(
                            engines = engines,
                            defaultEngineId = defaultEngineId,
                            checkedEngineIds = checkedEngineIds,
                        ),
                    onEngineCheckedChange = { id, checked -> checkedChanges.add(id to checked) },
                )
            }
        }
    }

    private fun setDeleteAction(enabled: Boolean) {
        composeTestRule.setContent {
            FocusTheme { DeleteSearchEnginesAction(enabled = enabled, onClick = { deleteClicks++ }) }
        }
    }

    private fun engineRow(name: String) = composeTestRule.onNode(hasTestTag(Tags.ENGINE_ROW) and hasText(name))

    @Test
    fun `a row is shown for every search engine`() {
        setScreen()

        composeTestRule.onAllNodesWithTag(Tags.ENGINE_ROW).assertCountEquals(engines.size)
        engines.forEach { engineRow(it.name).assertIsDisplayed() }
    }

    @Test
    fun `rows reflect the checked search engines`() {
        setScreen(checkedEngineIds = setOf("bing"))

        engineRow("Bing").assertIsOn()
        engineRow("Google").assertIsOff()
        engineRow("DuckDuckGo").assertIsOff()
    }

    @Test
    fun `the default search engine row is disabled and can't be checked`() {
        setScreen(defaultEngineId = "google")

        engineRow("Google").assertIsNotEnabled().performClick()
        engineRow("Bing").assertIsEnabled()
        engineRow("DuckDuckGo").assertIsEnabled()

        assertEquals(emptyList<Pair<String, Boolean>>(), checkedChanges)
    }

    @Test
    fun `clicking an unchecked row reports it as checked`() {
        setScreen()

        engineRow("DuckDuckGo").performClick()

        assertEquals(listOf("duckduckgo" to true), checkedChanges)
    }

    @Test
    fun `clicking a checked row reports it as unchecked`() {
        setScreen(checkedEngineIds = setOf("bing"))

        engineRow("Bing").performClick()

        assertEquals(listOf("bing" to false), checkedChanges)
    }

    @Test
    fun `delete action is enabled and reports clicks`() {
        setDeleteAction(enabled = true)

        composeTestRule
            .onNodeWithTag(Tags.DELETE)
            .assertContentDescriptionEquals(testContext.getString(R.string.preference_search_remove))
            .assertIsEnabled()
            .performClick()

        assertEquals(1, deleteClicks)
    }

    @Test
    fun `delete action is disabled when nothing is checked`() {
        setDeleteAction(enabled = false)

        composeTestRule.onNodeWithTag(Tags.DELETE).assertIsNotEnabled().performClick()

        assertEquals(0, deleteClicks)
    }
}
