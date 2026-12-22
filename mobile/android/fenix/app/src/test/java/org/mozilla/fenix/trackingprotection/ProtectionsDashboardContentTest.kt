/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import android.view.ContextThemeWrapper
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.every
import java.text.NumberFormat
import mozilla.components.compose.base.theme.Theme
import mozilla.components.feature.protection.dashboard.R as protectionDashboardR
import mozilla.components.feature.protection.dashboard.TrackerCategory
import mozilla.components.feature.protection.dashboard.TrackersBlockedCategory
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.theme.FirefoxTheme

@RunWith(AndroidJUnit4::class)
class ProtectionsDashboardContentTest {
    @get:Rule val composeTestRule = createComposeRule()

    @Before
    fun setUp() {
        every { testContext.components.appStore } returns AppStore()
    }

    @Test
    fun `when no trackers were blocked in the last 30 days the headline asks to browse and the all-time total stays`() {
        val allTimeCount = 5
        composeTestRule.setContent {
            CompositionLocalProvider(
                LocalContext provides ContextThemeWrapper(LocalContext.current, R.style.NormalTheme)
            ) {
                FirefoxTheme(theme = Theme.Light) {
                    ProtectionsDashboardContent(
                        totalTrackersBlockedAllTime = allTimeCount,
                        trackersBlockedLast30Days = emptyList(),
                        trackerCategoryHosts = null,
                        onShowTrackerCategoryDetails = {},
                        onHideTrackerCategoryDetails = {},
                        onDismiss = {},
                    )
                }
            }
        }

        val expectedHeadline =
            testContext.getString(protectionDashboardR.string.mozac_protections_dashboard_empty_30_day_title)
        val formattedCount =
            NumberFormat.getIntegerInstance(testContext.resources.configuration.locales[0]).format(allTimeCount)
        val expectedTotal =
            testContext.resources.getQuantityString(
                protectionDashboardR.plurals.mozac_protections_dashboard_trackers_blocked_in_total,
                allTimeCount,
                formattedCount,
            )

        composeTestRule.onNodeWithText(expectedHeadline).assertIsDisplayed()
        composeTestRule.onNodeWithText(expectedTotal).assertIsDisplayed()
    }

    @Test
    fun `when trackers were blocked in the last 30 days the browse headline is not shown`() {
        val categories =
            listOf(
                TrackersBlockedCategory(
                    icon = iconsR.drawable.mozac_ic_cookies_24,
                    name = R.plurals.trackers_blocked_panel_num_cross_site_cookies,
                    count = 3,
                    category = TrackerCategory.CROSS_SITE_COOKIES,
                )
            )
        composeTestRule.setContent {
            CompositionLocalProvider(
                LocalContext provides ContextThemeWrapper(LocalContext.current, R.style.NormalTheme)
            ) {
                FirefoxTheme(theme = Theme.Light) {
                    ProtectionsDashboardContent(
                        totalTrackersBlockedAllTime = 3,
                        trackersBlockedLast30Days = categories,
                        trackerCategoryHosts = null,
                        onShowTrackerCategoryDetails = {},
                        onHideTrackerCategoryDetails = {},
                        onDismiss = {},
                    )
                }
            }
        }

        val browseHeadline =
            testContext.getString(protectionDashboardR.string.mozac_protections_dashboard_empty_30_day_title)
        val nonEmptyTitle =
            testContext.getString(
                protectionDashboardR.string.mozac_protections_dashboard_trackers_blocked_last_30_days_title
            )

        composeTestRule.onNodeWithText(browseHeadline).assertDoesNotExist()
        composeTestRule.onNodeWithText(nonEmptyTitle, substring = true).assertIsDisplayed()
    }

    @Test
    fun `the category rows are shown from top to bottom in the order they are given`() {
        val categories =
            listOf(
                TrackersBlockedCategory(
                    icon = iconsR.drawable.mozac_ic_image_24,
                    name = R.plurals.trackers_blocked_panel_num_trackers_2,
                    count = 11,
                    category = TrackerCategory.TRACKING_CONTENT,
                ),
                TrackersBlockedCategory(
                    icon = iconsR.drawable.mozac_ic_thumbs_down_24,
                    name = R.plurals.trackers_blocked_panel_num_social_media_trackers,
                    count = 7,
                    category = TrackerCategory.SOCIAL_MEDIA_TRACKERS,
                ),
                TrackersBlockedCategory(
                    icon = iconsR.drawable.mozac_ic_cookies_24,
                    name = R.plurals.trackers_blocked_panel_num_cross_site_cookies,
                    count = 3,
                    category = TrackerCategory.CROSS_SITE_COOKIES,
                ),
            )
        composeTestRule.setContent {
            CompositionLocalProvider(
                LocalContext provides ContextThemeWrapper(LocalContext.current, R.style.NormalTheme)
            ) {
                FirefoxTheme(theme = Theme.Light) {
                    ProtectionsDashboardContent(
                        totalTrackersBlockedAllTime = 21,
                        trackersBlockedLast30Days = categories,
                        trackerCategoryHosts = null,
                        onShowTrackerCategoryDetails = {},
                        onHideTrackerCategoryDetails = {},
                        onDismiss = {},
                    )
                }
            }
        }

        val rowTops = categories.map {
            val label = testContext.resources.getQuantityString(it.name, it.count, it.count)
            composeTestRule.onNodeWithText(label).getUnclippedBoundsInRoot().top
        }

        assertTrue(
            "Rows are not in the given order: $rowTops",
            rowTops.zipWithNext().all { (above, below) -> above < below },
        )
    }
}
