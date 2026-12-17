/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.ui.preferences

import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class PreferenceSectionHeaderTest {

    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `WHEN the section header is shown THEN its title is displayed`() {
        composeTestRule.setContent {
            FocusTheme {
                PreferenceSectionHeader(title = "Developer tools")
            }
        }

        composeTestRule.onNodeWithText("Developer tools").assertIsDisplayed()
    }

    @Test
    fun `WHEN the section header is shown THEN it is a heading`() {
        composeTestRule.setContent {
            FocusTheme {
                PreferenceSectionHeader(title = "Developer tools")
            }
        }

        composeTestRule
            .onNodeWithText("Developer tools")
            .assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
    }

    @Test
    fun `WHEN the section header is shown THEN it is not clickable`() {
        composeTestRule.setContent {
            FocusTheme {
                PreferenceSectionHeader(title = "Developer tools")
            }
        }

        composeTestRule.onNodeWithText("Developer tools").assertHasNoClickAction()
    }

    @Test
    fun `GIVEN a modifier WHEN the section header is shown THEN the modifier is applied`() {
        composeTestRule.setContent {
            FocusTheme {
                PreferenceSectionHeader(title = "Developer tools", modifier = Modifier.testTag("header"))
            }
        }

        composeTestRule.onNodeWithTag("header").assertTextEquals("Developer tools")
    }
}
