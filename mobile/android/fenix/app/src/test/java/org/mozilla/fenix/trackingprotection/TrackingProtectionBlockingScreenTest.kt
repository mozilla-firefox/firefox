/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.R as composeBaseR
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R

@RunWith(AndroidJUnit4::class)
class TrackingProtectionBlockingScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private var navigateUpCount = 0

    @Test
    fun `GIVEN every category is blocked WHEN the screen is displayed THEN the mode, header and each category with its description are shown`() {
        setContent(TrackingProtectionMode.STRICT, BlockedTrackerCategory.entries)

        composeTestRule
            .onNodeWithText(testContext.getString(TrackingProtectionMode.STRICT.titleRes))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.enhanced_tracking_protection_blocked))
            .assertIsDisplayed()
        BlockedTrackerCategory.entries.forEach { category ->
            composeTestRule
                .onNodeWithText(testContext.getString(category.titleRes))
                .performScrollTo()
                .assertIsDisplayed()
                .assertTextEquals(
                    testContext.getString(category.titleRes),
                    testContext.getString(category.descriptionRes),
                )
        }
    }

    @Test
    fun `GIVEN a category is not blocked WHEN the screen is displayed THEN it is not shown`() {
        setContent(
            TrackingProtectionMode.STANDARD,
            BlockedTrackerCategory.entries - BlockedTrackerCategory.TRACKING_CONTENT,
        )

        composeTestRule
            .onNodeWithText(testContext.getString(TrackingProtectionMode.STANDARD.titleRes))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(BlockedTrackerCategory.TRACKING_CONTENT.titleRes))
            .assertDoesNotExist()
    }

    @Test
    fun `GIVEN the screen is displayed WHEN the navigate up button is clicked THEN the screen is navigated up`() {
        setContent(TrackingProtectionMode.CUSTOM, emptyList())

        composeTestRule
            .onNodeWithContentDescription(
                testContext.getString(
                    composeBaseR.string.mozac_compose_base_top_app_bar_navigate_up_content_description
                )
            )
            .performClick()

        assertEquals(1, navigateUpCount)
    }

    private fun setContent(protectionMode: TrackingProtectionMode, blockedCategories: List<BlockedTrackerCategory>) {
        composeTestRule.setContent {
            TrackingProtectionBlockingScreen(
                protectionMode = protectionMode,
                blockedCategories = blockedCategories,
                onNavigateUp = { navigateUpCount++ },
            )
        }
    }
}
