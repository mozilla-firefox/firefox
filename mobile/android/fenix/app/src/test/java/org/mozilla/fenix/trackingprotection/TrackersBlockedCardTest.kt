/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.theme.Theme
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

@RunWith(AndroidJUnit4::class)
class TrackersBlockedCardTest {
    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `tapping the pill opens the privacy report`() {
        var privacyReportTaps = 0
        composeTestRule.setContent {
            FirefoxTheme(theme = Theme.Light) {
                TrackersBlockedCard(
                    trackersBlockedCount = 3,
                    onPrivacyReportTapped = { privacyReportTaps++ },
                )
            }
        }

        composeTestRule.onNodeWithTag(PROTECTION_STATUS_PILL_TEST_TAG).performClick()

        assertEquals(1, privacyReportTaps)
    }

    @Test
    fun `long pressing the pill shows Remove and choosing it removes the card`() {
        var privacyReportTaps = 0
        var removals = 0
        composeTestRule.setContent {
            FirefoxTheme(theme = Theme.Light) {
                TrackersBlockedCard(
                    trackersBlockedCount = 3,
                    onPrivacyReportTapped = { privacyReportTaps++ },
                    onRemove = { removals++ },
                )
            }
        }

        val removeLabel = testContext.getString(R.string.trackers_blocked_menu_item_remove)
        val pill = composeTestRule.onNodeWithTag(PROTECTION_STATUS_PILL_TEST_TAG)
        pill.assert(
            SemanticsMatcher("long press is announced as '$removeLabel'") {
                it.config.getOrNull(SemanticsActions.OnLongClick)?.label == removeLabel
            }
        )
        pill.performTouchInput { longClick() }

        composeTestRule.onNodeWithText(removeLabel).performClick()

        assertEquals(1, removals)
        assertEquals(0, privacyReportTaps)
    }

    @Test
    fun `the pill can still be removed when tapping it does nothing`() {
        var removals = 0
        composeTestRule.setContent {
            FirefoxTheme(theme = Theme.Light) {
                TrackersBlockedCard(
                    trackersBlockedCount = 3,
                    onPrivacyReportTapped = null,
                    onRemove = { removals++ },
                )
            }
        }

        val removeLabel = testContext.getString(R.string.trackers_blocked_menu_item_remove)
        val pill = composeTestRule.onNodeWithTag(PROTECTION_STATUS_PILL_TEST_TAG)
        pill.performClick()

        composeTestRule.onNodeWithText(removeLabel).assertDoesNotExist()
        assertEquals(0, removals)

        pill.performTouchInput { longClick() }
        composeTestRule.onNodeWithText(removeLabel).performClick()

        assertEquals(1, removals)
    }

    @Test
    fun `the pill cannot be tapped or long pressed when it has no actions`() {
        composeTestRule.setContent {
            FirefoxTheme(theme = Theme.Light) {
                TrackersBlockedCard(
                    trackersBlockedCount = 3,
                    onPrivacyReportTapped = null,
                    onRemove = null,
                )
            }
        }

        composeTestRule
            .onNodeWithTag(PROTECTION_STATUS_PILL_TEST_TAG)
            .assertHasNoClickAction()
            .assert(SemanticsMatcher.keyNotDefined(SemanticsActions.OnLongClick))
    }

    @Test
    fun `the pill has no long press when it cannot be removed`() {
        var privacyReportTaps = 0
        composeTestRule.setContent {
            FirefoxTheme(theme = Theme.Light) {
                TrackersBlockedCard(
                    trackersBlockedCount = 3,
                    onPrivacyReportTapped = { privacyReportTaps++ },
                    onRemove = null,
                )
            }
        }

        val pill = composeTestRule.onNodeWithTag(PROTECTION_STATUS_PILL_TEST_TAG)
        pill.assert(SemanticsMatcher.keyNotDefined(SemanticsActions.OnLongClick))
        pill.performClick()

        assertEquals(1, privacyReportTaps)
    }
}
