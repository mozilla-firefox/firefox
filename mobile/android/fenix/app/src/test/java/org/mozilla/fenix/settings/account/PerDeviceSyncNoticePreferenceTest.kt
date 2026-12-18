/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.account

import android.view.LayoutInflater
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.preference.PreferenceViewHolder
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.assertEquals
import mozilla.components.support.test.robolectric.testContext
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R

@RunWith(AndroidJUnit4::class)
class PerDeviceSyncNoticePreferenceTest {

    @get:Rule val composeTestRule = createComposeRule()

    private var learnMoreClicks = 0
    private var dismissClicks = 0

    @Test
    fun `GIVEN a per-device sync notice WHEN it is shown THEN the message and the actions are displayed`() {
        setContent()

        composeTestRule.onNodeWithTag(AccountSettingsTestTag.PER_DEVICE_SYNC_NOTICE).assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.per_device_sync_notice_message))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithContentDescription(
                label = testContext.getString(R.string.per_device_sync_notice_learn_more),
                substring = true,
            )
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.content_description_close_button))
            .assertIsDisplayed()
    }

    @Test
    fun `GIVEN a per-device sync notice WHEN learn more is clicked THEN only the learn more callback is invoked`() {
        setContent()

        composeTestRule
            .onNodeWithContentDescription(
                label = testContext.getString(R.string.per_device_sync_notice_learn_more),
                substring = true,
            )
            .performClick()

        assertEquals(1, learnMoreClicks)
        assertEquals(0, dismissClicks)
    }

    @Test
    fun `GIVEN a per-device sync notice WHEN the close button is clicked THEN only the dismiss callback is invoked`() {
        setContent()

        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.content_description_close_button))
            .performClick()

        assertEquals(1, dismissClicks)
        assertEquals(0, learnMoreClicks)
    }

    @Test
    fun `GIVEN a per-device sync notice preference WHEN it is bound multiple times THEN onShown is invoked once`() {
        var shownCount = 0
        val preference =
            PerDeviceSyncNoticePreference(testContext).apply {
                onShown = { shownCount++ }
            }

        val view = LayoutInflater.from(testContext).inflate(R.layout.compose_preference, null)
        val holder = PreferenceViewHolder.createInstanceForTests(view)

        preference.onBindViewHolder(holder)
        preference.onBindViewHolder(holder)

        assertEquals(1, shownCount)
    }

    private fun setContent() {
        composeTestRule.setContent {
            PerDeviceSyncNotice(
                onLearnMoreClick = { learnMoreClicks++ },
                onDismiss = { dismissClicks++ },
            )
        }
    }
}
