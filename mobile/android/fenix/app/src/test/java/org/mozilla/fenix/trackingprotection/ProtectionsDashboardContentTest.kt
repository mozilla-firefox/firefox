/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import android.view.ContextThemeWrapper
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.every
import java.text.NumberFormat
import mozilla.components.compose.base.theme.Theme
import mozilla.components.feature.protection.dashboard.R as protectionDashboardR
import mozilla.components.feature.protection.dashboard.TrackerCategory
import mozilla.components.feature.protection.dashboard.TrackersBlockedCategory
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.blockedtrackers.TrackerCategoryHosts
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.theme.FirefoxTheme

@RunWith(AndroidJUnit4::class)
class ProtectionsDashboardContentTest {
    @get:Rule val composeTestRule = createComposeRule()

    private lateinit var backDispatcher: OnBackPressedDispatcher

    private val trackingContent =
        TrackersBlockedCategory(
            icon = iconsR.drawable.mozac_ic_image_24,
            name = R.plurals.trackers_blocked_panel_num_trackers_2,
            count = 11,
            category = TrackerCategory.TRACKING_CONTENT,
        )

    private val crossSiteCookies =
        TrackersBlockedCategory(
            icon = iconsR.drawable.mozac_ic_cookies_24,
            name = R.plurals.trackers_blocked_panel_num_cross_site_cookies,
            count = 3,
            category = TrackerCategory.CROSS_SITE_COOKIES,
        )

    private val trackingContentHosts = TrackerCategoryHosts(TrackerCategory.TRACKING_CONTENT, listOf("tracker.example"))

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
                        onClearCookiesAndSiteDataClick = {},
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
                        onClearCookiesAndSiteDataClick = {},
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
                        onClearCookiesAndSiteDataClick = {},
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

    @Test
    fun `the clear cookies and site data row is shown below the last category`() {
        val categories =
            listOf(
                TrackersBlockedCategory(
                    icon = iconsR.drawable.mozac_ic_image_24,
                    name = R.plurals.trackers_blocked_panel_num_trackers_2,
                    count = 11,
                    category = TrackerCategory.TRACKING_CONTENT,
                ),
                TrackersBlockedCategory(
                    icon = iconsR.drawable.mozac_ic_cookies_24,
                    name = R.plurals.trackers_blocked_panel_num_cross_site_cookies,
                    count = 3,
                    category = TrackerCategory.CROSS_SITE_COOKIES,
                ),
            )
        setDashboardContent(totalTrackersBlockedAllTime = 14, categories = categories)

        val lastCategory = categories.last()
        val lastCategoryLabel =
            testContext.resources.getQuantityString(lastCategory.name, lastCategory.count, lastCategory.count)
        val lastCategoryBottom = composeTestRule.onNodeWithText(lastCategoryLabel).getUnclippedBoundsInRoot().bottom
        val row = composeTestRule.onNodeWithContentDescription(clearCookiesAndSiteDataLabel)

        row.assertIsDisplayed()
        assertTrue(
            "The row starts above the bottom of the last category",
            row.getUnclippedBoundsInRoot().top >= lastCategoryBottom,
        )
    }

    @Test
    fun `when no trackers were blocked the clear cookies and site data row is still shown`() {
        setDashboardContent(totalTrackersBlockedAllTime = 0, categories = emptyList())

        composeTestRule.onNodeWithContentDescription(clearCookiesAndSiteDataLabel).assertIsDisplayed()
    }

    @Test
    fun `clicking the clear cookies and site data row invokes the callback once`() {
        var clicks = 0
        setDashboardContent(
            totalTrackersBlockedAllTime = 0,
            categories = emptyList(),
            onClearCookiesAndSiteDataClick = { clicks++ },
        )

        composeTestRule.onNodeWithContentDescription(clearCookiesAndSiteDataLabel).performClick()

        assertEquals(1, clicks)
    }

    @Test
    fun `clicking a category row invokes the callback once with the category of that row`() {
        val shownCategories = mutableListOf<TrackerCategory>()
        setDashboardContent(
            totalTrackersBlockedAllTime = 14,
            categories = listOf(trackingContent, crossSiteCookies),
            onShowTrackerCategoryDetails = { shownCategories.add(it) },
        )

        composeTestRule.onNodeWithText(crossSiteCookies.rowLabel).performClick()
        composeTestRule.waitForIdle()

        assertEquals(listOf(TrackerCategory.CROSS_SITE_COOKIES), shownCategories)
    }

    @Test
    fun `when the domains of the clicked category are loaded they replace the dashboard`() {
        setDashboardContent(
            totalTrackersBlockedAllTime = 14,
            categories = listOf(trackingContent, crossSiteCookies),
            trackerCategoryHosts = trackingContentHosts,
        )

        composeTestRule.onNodeWithText(trackingContent.rowLabel).performClick()
        composeTestRule.waitForIdle()

        composeTestRule.onNodeWithText(trackingContentHeading).assertIsDisplayed()
        trackingContentHosts.hosts.forEach { composeTestRule.onNodeWithText(it).assertIsDisplayed() }
        composeTestRule.onNodeWithContentDescription(clearCookiesAndSiteDataLabel).assertDoesNotExist()
    }

    @Test
    fun `while the domains of the clicked category are loading the dashboard stays until they arrive`() {
        val shownCategories = mutableListOf<TrackerCategory>()
        val otherCategoryHosts = TrackerCategoryHosts(TrackerCategory.CROSS_SITE_COOKIES, listOf("other.example"))
        val hosts = mutableStateOf<TrackerCategoryHosts?>(otherCategoryHosts)
        composeTestRule.setContent {
            CompositionLocalProvider(
                LocalContext provides ContextThemeWrapper(LocalContext.current, R.style.NormalTheme)
            ) {
                FirefoxTheme(theme = Theme.Light) {
                    ProtectionsDashboardContent(
                        totalTrackersBlockedAllTime = 14,
                        trackersBlockedLast30Days = listOf(trackingContent, crossSiteCookies),
                        trackerCategoryHosts = hosts.value,
                        onShowTrackerCategoryDetails = { shownCategories.add(it) },
                        onHideTrackerCategoryDetails = {},
                        onClearCookiesAndSiteDataClick = {},
                        onDismiss = {},
                    )
                }
            }
        }

        composeTestRule.onNodeWithText(trackingContent.rowLabel).performClick()
        composeTestRule.waitForIdle()

        assertEquals(listOf(TrackerCategory.TRACKING_CONTENT), shownCategories)
        composeTestRule.onNodeWithContentDescription(clearCookiesAndSiteDataLabel).assertIsDisplayed()
        composeTestRule.onNodeWithText(trackingContentHeading).assertDoesNotExist()
        composeTestRule.onNodeWithText(otherCategoryHosts.hosts.first()).assertDoesNotExist()

        hosts.value = trackingContentHosts
        composeTestRule.waitForIdle()

        composeTestRule.onNodeWithText(trackingContentHeading).assertIsDisplayed()
        composeTestRule.onNodeWithText(trackingContentHosts.hosts.first()).assertIsDisplayed()
        composeTestRule.onNodeWithContentDescription(clearCookiesAndSiteDataLabel).assertDoesNotExist()
    }

    @Test
    fun `pressing system back while the details of a category are shown brings the dashboard back`() {
        var hideCalls = 0
        var dismissCalls = 0
        setDashboardContent(
            totalTrackersBlockedAllTime = 14,
            categories = listOf(trackingContent, crossSiteCookies),
            trackerCategoryHosts = trackingContentHosts,
            onHideTrackerCategoryDetails = { hideCalls++ },
            onDismiss = { dismissCalls++ },
        )
        composeTestRule.onNodeWithText(trackingContent.rowLabel).performClick()
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithText(trackingContentHeading).assertIsDisplayed()

        composeTestRule.runOnIdle { backDispatcher.onBackPressed() }
        composeTestRule.waitForIdle()

        composeTestRule.onNodeWithContentDescription(clearCookiesAndSiteDataLabel).assertIsDisplayed()
        composeTestRule.onNodeWithText(trackingContentHeading).assertDoesNotExist()
        composeTestRule.onNodeWithText(trackingContentHosts.hosts.first()).assertDoesNotExist()
        assertEquals(1, hideCalls)
        assertEquals(0, dismissCalls)
    }

    @Test
    fun `clicking the back button of the details of a category brings the dashboard back`() {
        var hideCalls = 0
        var dismissCalls = 0
        setDashboardContent(
            totalTrackersBlockedAllTime = 14,
            categories = listOf(trackingContent, crossSiteCookies),
            trackerCategoryHosts = trackingContentHosts,
            onHideTrackerCategoryDetails = { hideCalls++ },
            onDismiss = { dismissCalls++ },
        )
        composeTestRule.onNodeWithText(trackingContent.rowLabel).performClick()
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithText(trackingContentHeading).assertIsDisplayed()

        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.etp_back_button_content_description))
            .performClick()
        composeTestRule.waitForIdle()

        composeTestRule.onNodeWithContentDescription(clearCookiesAndSiteDataLabel).assertIsDisplayed()
        composeTestRule.onNodeWithText(trackingContentHeading).assertDoesNotExist()
        composeTestRule.onNodeWithText(trackingContentHosts.hosts.first()).assertDoesNotExist()
        assertEquals(1, hideCalls)
        assertEquals(0, dismissCalls)
    }

    @Test
    fun `pressing system back on the dashboard invokes the dismiss callback once`() {
        var dismissCalls = 0
        setDashboardContent(
            totalTrackersBlockedAllTime = 14,
            categories = listOf(trackingContent, crossSiteCookies),
            onDismiss = { dismissCalls++ },
        )

        composeTestRule.runOnIdle { backDispatcher.onBackPressed() }

        composeTestRule.runOnIdle { assertEquals(1, dismissCalls) }
    }

    private val clearCookiesAndSiteDataLabel
        get() = testContext.getString(R.string.tracker_protections_dashboard_clear_cookies_and_site_data)

    private val TrackersBlockedCategory.rowLabel
        get() = testContext.resources.getQuantityString(name, count, count)

    private val trackingContentHeading
        get() =
            testContext.resources.getQuantityString(
                R.plurals.protections_dashboard_blocked_tracking_content,
                trackingContent.count,
                trackingContent.count,
            )

    private fun setDashboardContent(
        totalTrackersBlockedAllTime: Int,
        categories: List<TrackersBlockedCategory>,
        trackerCategoryHosts: TrackerCategoryHosts? = null,
        onShowTrackerCategoryDetails: (TrackerCategory) -> Unit = {},
        onHideTrackerCategoryDetails: () -> Unit = {},
        onClearCookiesAndSiteDataClick: () -> Unit = {},
        onDismiss: () -> Unit = {},
    ) {
        composeTestRule.setContent {
            backDispatcher = requireNotNull(LocalOnBackPressedDispatcherOwner.current).onBackPressedDispatcher
            CompositionLocalProvider(
                LocalContext provides ContextThemeWrapper(LocalContext.current, R.style.NormalTheme)
            ) {
                FirefoxTheme(theme = Theme.Light) {
                    ProtectionsDashboardContent(
                        totalTrackersBlockedAllTime = totalTrackersBlockedAllTime,
                        trackersBlockedLast30Days = categories,
                        trackerCategoryHosts = trackerCategoryHosts,
                        onShowTrackerCategoryDetails = onShowTrackerCategoryDetails,
                        onHideTrackerCategoryDetails = onHideTrackerCategoryDetails,
                        onClearCookiesAndSiteDataClick = onClearCookiesAndSiteDataClick,
                        onDismiss = onDismiss,
                    )
                }
            }
        }
    }
}
