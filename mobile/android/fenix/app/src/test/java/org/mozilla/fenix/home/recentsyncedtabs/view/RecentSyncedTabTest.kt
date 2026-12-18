/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.recentsyncedtabs.view

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.utils.LocalUnderTest
import mozilla.components.concept.sync.DeviceType
import mozilla.components.support.test.robolectric.testContext
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.home.recentsyncedtabs.RecentSyncedTab

@RunWith(AndroidJUnit4::class)
class RecentSyncedTabTest {

    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `GIVEN the per-device Sync copy is enabled WHEN a synced tab is shown THEN the button invites to view open tabs from other devices`() {
        setContent(isPerDeviceSyncCopyEnabled = true)

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.recent_tabs_view_open_tabs_from_other_devices))
            .assertIsDisplayed()
    }

    @Test
    fun `GIVEN the per-device Sync copy is disabled WHEN a synced tab is shown THEN the button invites to see all synced tabs`() {
        setContent(isPerDeviceSyncCopyEnabled = false)

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.recent_tabs_see_all_synced_tabs_button_text))
            .assertIsDisplayed()
    }

    private fun setContent(isPerDeviceSyncCopyEnabled: Boolean) {
        composeTestRule.setContent {
            CompositionLocalProvider(LocalUnderTest provides true) {
                RecentSyncedTab(
                    tab =
                        RecentSyncedTab(
                            deviceDisplayName = "device name",
                            deviceType = DeviceType.DESKTOP,
                            title = "title",
                            url = "url",
                            previewImageUrl = null,
                        ),
                    isPerDeviceSyncCopyEnabled = isPerDeviceSyncCopyEnabled,
                    onRecentSyncedTabClick = {},
                    onSeeAllSyncedTabsButtonClick = {},
                    onRemoveSyncedTab = {},
                )
            }
        }
    }
}
