/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.ui.preferences

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onChildren
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

private const val TAG = "preference"

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class PreferenceComponentsTest {

    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `PreferenceCategory shows its title as a heading`() {
        composeTestRule.setContent {
            FocusTheme {
                PreferenceCategory(title = "Theme", modifier = Modifier.testTag(TAG))
            }
        }

        composeTestRule.onNodeWithText("Theme").assertIsDisplayed()
        composeTestRule.onNodeWithTag(TAG).assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
    }

    @Test
    fun `TextPreference shows its title and summary`() {
        composeTestRule.setContent {
            FocusTheme {
                TextPreference(title = "Language", summary = "System default")
            }
        }

        composeTestRule.onNodeWithText("Language").assertIsDisplayed()
        composeTestRule.onNodeWithText("System default").assertIsDisplayed()
    }

    @Test
    fun `GIVEN no summary WHEN TextPreference is shown THEN only the title is shown`() {
        composeTestRule.setContent {
            FocusTheme {
                TextPreference(title = "Language", modifier = Modifier.testTag(TAG))
            }
        }

        composeTestRule.onNodeWithText("Language").assertIsDisplayed()
        composeTestRule.onNodeWithTag(TAG, useUnmergedTree = true).onChildren().assertCountEquals(1)
    }

    @Test
    fun `GIVEN an onClick WHEN TextPreference is clicked THEN onClick is invoked`() {
        var clicks = 0
        composeTestRule.setContent {
            FocusTheme {
                TextPreference(title = "Language", modifier = Modifier.testTag(TAG), onClick = { clicks++ })
            }
        }

        composeTestRule.onNodeWithTag(TAG).assertHasClickAction().assertIsEnabled().performClick()

        assertEquals(1, clicks)
    }

    @Test
    fun `GIVEN no onClick THEN TextPreference is not clickable`() {
        composeTestRule.setContent {
            FocusTheme {
                TextPreference(title = "Language", modifier = Modifier.testTag(TAG))
            }
        }

        composeTestRule.onNodeWithTag(TAG).assertHasNoClickAction()
    }

    @Test
    fun `GIVEN a disabled TextPreference WHEN it is clicked THEN onClick is not invoked`() {
        var clicks = 0
        composeTestRule.setContent {
            FocusTheme {
                TextPreference(
                    title = "Language",
                    modifier = Modifier.testTag(TAG),
                    enabled = false,
                    onClick = { clicks++ },
                )
            }
        }

        composeTestRule.onNodeWithTag(TAG).assertIsNotEnabled().performClick()

        assertEquals(0, clicks)
    }

    @Test
    fun `GIVEN a selected RadioButtonPreference THEN it is selected`() {
        composeTestRule.setContent {
            FocusTheme {
                RadioButtonPreference(title = "Dark", selected = true, onClick = {}, modifier = Modifier.testTag(TAG))
            }
        }

        composeTestRule.onNodeWithText("Dark").assertIsDisplayed()
        composeTestRule.onNodeWithTag(TAG).assertIsSelected()
    }

    @Test
    fun `GIVEN an unselected RadioButtonPreference WHEN it is clicked THEN onClick is invoked`() {
        var clicks = 0
        composeTestRule.setContent {
            FocusTheme {
                RadioButtonPreference(
                    title = "Dark",
                    selected = false,
                    onClick = { clicks++ },
                    modifier = Modifier.testTag(TAG),
                )
            }
        }

        composeTestRule.onNodeWithTag(TAG).assertIsNotSelected().performClick()

        assertEquals(1, clicks)
    }

    @Test
    fun `GIVEN a disabled RadioButtonPreference WHEN it is clicked THEN onClick is not invoked`() {
        var clicks = 0
        composeTestRule.setContent {
            FocusTheme {
                RadioButtonPreference(
                    title = "Dark",
                    selected = false,
                    onClick = { clicks++ },
                    modifier = Modifier.testTag(TAG),
                    enabled = false,
                )
            }
        }

        composeTestRule.onNodeWithTag(TAG).assertIsNotEnabled().performClick()

        assertEquals(0, clicks)
    }

    @Test
    fun `SwitchPreference shows its title and summary and follows checked`() {
        var checked by mutableStateOf(false)
        composeTestRule.setContent {
            FocusTheme {
                SwitchPreference(
                    title = "Block JavaScript",
                    summary = "Some pages may not work properly",
                    checked = checked,
                    onCheckedChange = {},
                    modifier = Modifier.testTag(TAG),
                )
            }
        }

        composeTestRule.onNodeWithText("Block JavaScript").assertIsDisplayed()
        composeTestRule.onNodeWithText("Some pages may not work properly").assertIsDisplayed()
        composeTestRule.onNodeWithTag(TAG).assertIsOff()

        checked = true

        composeTestRule.onNodeWithTag(TAG).assertIsOn()
    }

    @Test
    fun `WHEN a SwitchPreference row is clicked THEN onCheckedChange is invoked with the inverted value`() {
        val changes = mutableListOf<Boolean>()
        var checked by mutableStateOf(false)
        composeTestRule.setContent {
            FocusTheme {
                SwitchPreference(
                    title = "Block JavaScript",
                    checked = checked,
                    onCheckedChange = { changes.add(it) },
                    modifier = Modifier.testTag(TAG),
                )
            }
        }

        composeTestRule.onNodeWithTag(TAG).performClick()
        composeTestRule.onNodeWithTag(TAG).assertIsOff()

        checked = true
        composeTestRule.onNodeWithTag(TAG).performClick()

        assertEquals(listOf(true, false), changes)
    }

    @Test
    fun `GIVEN a disabled SwitchPreference WHEN it is clicked THEN onCheckedChange is not invoked`() {
        val changes = mutableListOf<Boolean>()
        composeTestRule.setContent {
            FocusTheme {
                SwitchPreference(
                    title = "Block JavaScript",
                    checked = true,
                    onCheckedChange = { changes.add(it) },
                    modifier = Modifier.testTag(TAG),
                    enabled = false,
                )
            }
        }

        composeTestRule.onNodeWithTag(TAG).assertIsNotEnabled().assertIsOn().performClick()

        assertEquals(emptyList<Boolean>(), changes)
    }
}
