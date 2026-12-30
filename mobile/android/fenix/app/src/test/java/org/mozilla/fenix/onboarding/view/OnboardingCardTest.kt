/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.onboarding.view

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.theme.Theme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.theme.FirefoxTheme

private const val FOOTER_TEXT = "footer"
private const val END_TEXT = "end of content"

private val CARD_HEIGHT = 300.dp
private val OVERFLOWING_CONTENT_HEIGHT = 600.dp

@RunWith(AndroidJUnit4::class)
class OnboardingCardTest {

    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `GIVEN content taller than the card WHEN scrolled THEN the footer stays displayed`() {
        composeTestRule.setContent {
            FirefoxTheme(Theme.Light) {
                OnboardingCard(
                    isSmallDevice = true,
                    footer = { Text(FOOTER_TEXT) },
                    modifier = Modifier.height(CARD_HEIGHT),
                ) {
                    Spacer(Modifier.height(OVERFLOWING_CONTENT_HEIGHT))
                    Text(END_TEXT)
                }
            }
        }

        composeTestRule.onNodeWithText(FOOTER_TEXT).assertIsDisplayed()
        composeTestRule.onNodeWithText(END_TEXT).assertIsNotDisplayed()

        composeTestRule.onNodeWithText(END_TEXT).performScrollTo()
        composeTestRule.onNodeWithText(FOOTER_TEXT).assertIsDisplayed()
        composeTestRule.onNodeWithText(END_TEXT).assertIsDisplayed()
    }
}
