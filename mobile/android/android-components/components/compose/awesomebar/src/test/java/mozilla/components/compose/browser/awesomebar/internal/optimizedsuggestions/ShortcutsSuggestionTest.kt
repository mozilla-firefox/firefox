/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.awesomebar.internal.optimizedsuggestions

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.browser.awesomebar.AwesomeBarTestTags
import mozilla.components.concept.awesomebar.AwesomeBar
import mozilla.components.support.test.mock
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ShortcutsSuggestionTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val provider: AwesomeBar.SuggestionProvider = mock()
    private val mozilla = AwesomeBar.Suggestion(provider, title = "Mozilla", description = "https://mozilla.org")
    private val untitled = AwesomeBar.Suggestion(provider, title = null, description = "https://firefox.com")

    @Test
    fun `WHEN shortcuts are displayed THEN show each shortcut with its title or else its description`() {
        composeTestRule.setContent {
            AcornTheme {
                ShortcutsSuggestion(shortcuts = listOf(mozilla, untitled), onShortcutClicked = {})
            }
        }

        composeTestRule.onAllNodesWithTag(AwesomeBarTestTags.SHORTCUT).assertCountEquals(2)
        composeTestRule.onNodeWithText("Mozilla").assertExists()
        composeTestRule.onNodeWithText("https://mozilla.org").assertDoesNotExist()
        composeTestRule.onNodeWithText("https://firefox.com").assertExists()
    }

    @Test
    fun `WHEN a shortcut is clicked THEN it is passed to the click listener`() {
        val clicked = mutableListOf<AwesomeBar.Suggestion>()
        composeTestRule.setContent {
            AcornTheme {
                ShortcutsSuggestion(shortcuts = listOf(mozilla, untitled), onShortcutClicked = { clicked += it })
            }
        }

        composeTestRule.onNodeWithText("https://firefox.com").performClick()

        assertEquals(listOf(untitled), clicked)
    }
}
