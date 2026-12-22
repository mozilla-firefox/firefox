/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.store

import android.os.Looper
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.every
import io.mockk.mockk
import mozilla.components.feature.protection.dashboard.TrackerCategory
import mozilla.components.feature.protection.dashboard.TrackersBlockedCategory
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.browser.browsingmode.BrowsingMode
import org.mozilla.fenix.browser.browsingmode.BrowsingModeManager
import org.mozilla.fenix.components.appstate.AppState
import org.mozilla.fenix.components.appstate.blockedtrackers.BlockedTrackersState
import org.mozilla.fenix.home.collections.migration.CollectionsMigrationCardState
import org.mozilla.fenix.termsofuse.store.PrivacyNoticeBannerState
import org.mozilla.fenix.utils.Settings
import org.robolectric.Shadows.shadowOf

@RunWith(AndroidJUnit4::class)
class HomepageStateTest {
    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `GIVEN blocked trackers state WHEN building normal HomepageState THEN trackersBlockedCount uses 30-day count`() {
        val blockedTrackersState =
            BlockedTrackersState(
                trackersBlockedCount = 500,
                trackersBlockedLast30Days =
                    listOf(
                        TrackersBlockedCategory(
                            iconsR.drawable.mozac_ic_cookies_24,
                            R.plurals.trackers_blocked_panel_num_cross_site_cookies,
                            12,
                            TrackerCategory.CROSS_SITE_COOKIES,
                        ),
                        TrackersBlockedCategory(
                            iconsR.drawable.mozac_ic_image_24,
                            R.plurals.trackers_blocked_panel_num_trackers_2,
                            8,
                            TrackerCategory.TRACKING_CONTENT,
                        ),
                    ),
            )
        val appState = AppState(blockedTrackersState = blockedTrackersState)
        val browsingModeManager: BrowsingModeManager = mockk { every { mode } returns BrowsingMode.Normal }
        val settings: Settings = mockk(relaxed = true)

        var builtState: HomepageState? = null
        composeTestRule.setContent {
            builtState =
                HomepageState.build(
                    appState = appState,
                    privacyNoticeBannerState = PrivacyNoticeBannerState(visible = false),
                    collectionsMigrationCardState = CollectionsMigrationCardState(visible = false),
                    browsingModeManager = browsingModeManager,
                    settings = settings,
                )
        }
        composeTestRule.waitForIdle()

        val normalState = builtState as HomepageState.Normal
        assertEquals(blockedTrackersState.trackersBlockedLast30DaysCount, normalState.trackersBlockedCount)
        assertEquals(20, normalState.trackersBlockedCount)
    }

    @Test
    fun `WHEN showPrivacyReportFeature turns off THEN HomepageState updates showPrivacyReport to false`() {
        val appState = AppState()
        val browsingModeManager: BrowsingModeManager = mockk { every { mode } returns BrowsingMode.Normal }
        val settings = Settings(testContext)
        settings.showPrivacyReportFeature = true

        var builtState: HomepageState? = null
        composeTestRule.setContent {
            builtState =
                HomepageState.build(
                    appState = appState,
                    privacyNoticeBannerState = PrivacyNoticeBannerState(visible = false),
                    collectionsMigrationCardState = CollectionsMigrationCardState(visible = false),
                    browsingModeManager = browsingModeManager,
                    settings = settings,
                )
        }
        composeTestRule.waitForIdle()
        assertTrue((builtState as HomepageState.Normal).showPrivacyReport)

        settings.showPrivacyReportFeature = false
        shadowOf(Looper.getMainLooper()).idle()
        composeTestRule.waitForIdle()

        assertFalse((builtState as HomepageState.Normal).showPrivacyReport)
    }
}
