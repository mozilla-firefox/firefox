/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import android.view.ContextThemeWrapper
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.theme.Theme
import mozilla.components.feature.protection.dashboard.TrackerCategory
import mozilla.components.feature.protection.dashboard.TrackersBlockedCategory
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

@RunWith(AndroidJUnit4::class)
class TrackerCategoryDetailsTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val crossSiteCookies =
        TrackersBlockedCategory(
            icon = iconsR.drawable.mozac_ic_cookies_24,
            name = R.plurals.trackers_blocked_panel_num_cross_site_cookies,
            count = 12,
            category = TrackerCategory.CROSS_SITE_COOKIES,
        )

    private val fingerprinters =
        TrackersBlockedCategory(
            icon = iconsR.drawable.mozac_ic_fingerprinter_24,
            name = R.plurals.trackers_blocked_panel_num_fingerprinters,
            count = 4,
            category = TrackerCategory.FINGERPRINTERS,
        )

    private val cryptominers =
        TrackersBlockedCategory(
            icon = iconsR.drawable.mozac_ic_cryptominer_24,
            name = R.plurals.trackers_blocked_panel_num_cryptominers,
            count = 3,
            category = TrackerCategory.CRYPTOMINERS,
        )

    @Test
    fun `while the domains are loading the heading and the description are shown without the empty message`() {
        setDetailsContent(category = crossSiteCookies, hosts = null)

        composeTestRule.onNodeWithText(crossSiteCookiesHeading).assertIsDisplayed()
        composeTestRule.onNodeWithText(crossSiteCookiesDescription).assertIsDisplayed()
        composeTestRule.onNodeWithText(noDetailsMessage).assertDoesNotExist()
    }

    @Test
    fun `when trackers were blocked but no domain was recorded the empty message is shown`() {
        setDetailsContent(category = crossSiteCookies, hosts = emptyList())

        composeTestRule.onNodeWithText(noDetailsMessage).assertIsDisplayed()
    }

    @Test
    fun `when fingerprinters were blocked but no domain was recorded the fingerprinters message is shown`() {
        setDetailsContent(category = fingerprinters, hosts = emptyList())

        val heading =
            testContext.resources.getQuantityString(
                R.plurals.protections_dashboard_blocked_fingerprinters,
                fingerprinters.count,
                fingerprinters.count,
            )

        composeTestRule.onNodeWithText(heading).assertIsDisplayed()
        composeTestRule.onNodeWithText(fingerprintersNoDetailsMessage).assertIsDisplayed()
        composeTestRule.onNodeWithText(noDetailsMessage).assertDoesNotExist()
    }

    @Test
    fun `when cryptominers were blocked but no domain was recorded the cryptominers heading, description and the empty message are shown`() {
        setDetailsContent(category = cryptominers, hosts = emptyList())

        val heading =
            testContext.resources.getQuantityString(
                R.plurals.protections_dashboard_blocked_cryptominers,
                cryptominers.count,
                cryptominers.count,
            )
        val description = testContext.getString(R.string.etp_cryptominers_description)

        composeTestRule.onNodeWithText(heading).assertIsDisplayed()
        composeTestRule.onNodeWithText(description).assertIsDisplayed()
        composeTestRule.onNodeWithText(noDetailsMessage).assertIsDisplayed()
    }

    @Test
    fun `when no trackers were blocked and no domain was recorded only the heading and the description are shown`() {
        setDetailsContent(category = crossSiteCookies.copy(count = 0), hosts = emptyList())

        val heading =
            testContext.resources.getQuantityString(R.plurals.protections_dashboard_blocked_cross_site_cookies, 0, 0)

        composeTestRule.onNodeWithText(heading).assertIsDisplayed()
        composeTestRule.onNodeWithText(crossSiteCookiesDescription).assertIsDisplayed()
        composeTestRule.onNodeWithText(noDetailsMessage).assertDoesNotExist()
    }

    @Test
    fun `when the domains are loaded every domain is shown and the empty message is not`() {
        val hosts = listOf("tracker.example", "ads.example.net")
        setDetailsContent(category = crossSiteCookies, hosts = hosts)

        hosts.forEach { composeTestRule.onNodeWithText(it).assertIsDisplayed() }
        composeTestRule.onNodeWithText(noDetailsMessage).assertDoesNotExist()
    }

    @Test
    fun `clicking the back button invokes the callback once`() {
        var clicks = 0
        setDetailsContent(category = crossSiteCookies, hosts = null, onBackButtonClick = { clicks++ })

        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.etp_back_button_content_description))
            .performClick()

        assertEquals(1, clicks)
    }

    private val appName
        get() = testContext.getString(R.string.app_name)

    private val noDetailsMessage
        get() = testContext.getString(R.string.protections_dashboard_tracker_category_no_details, appName)

    private val fingerprintersNoDetailsMessage
        get() = testContext.getString(R.string.protections_dashboard_fingerprinters_no_details, appName)

    private val crossSiteCookiesHeading
        get() =
            testContext.resources.getQuantityString(
                R.plurals.protections_dashboard_blocked_cross_site_cookies,
                crossSiteCookies.count,
                crossSiteCookies.count,
            )

    private val crossSiteCookiesDescription
        get() = testContext.getString(R.string.etp_cookies_description_2)

    private fun setDetailsContent(
        category: TrackersBlockedCategory,
        hosts: List<String>?,
        onBackButtonClick: () -> Unit = {},
    ) {
        composeTestRule.setContent {
            CompositionLocalProvider(
                LocalContext provides ContextThemeWrapper(LocalContext.current, R.style.NormalTheme)
            ) {
                FirefoxTheme(theme = Theme.Light) {
                    TrackerCategoryDetails(
                        category = category,
                        hosts = hosts,
                        onBackButtonClick = onBackButtonClick,
                    )
                }
            }
        }
    }
}
