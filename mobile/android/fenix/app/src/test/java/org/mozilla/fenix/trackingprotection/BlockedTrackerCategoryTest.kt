/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import io.mockk.every
import io.mockk.mockk
import org.junit.Assert.assertEquals
import org.junit.Test
import org.mozilla.fenix.R
import org.mozilla.fenix.trackingprotection.BlockedTrackerCategory.COOKIES
import org.mozilla.fenix.trackingprotection.BlockedTrackerCategory.CRYPTOMINERS
import org.mozilla.fenix.trackingprotection.BlockedTrackerCategory.KNOWN_FINGERPRINTERS
import org.mozilla.fenix.trackingprotection.BlockedTrackerCategory.REDIRECT_TRACKERS
import org.mozilla.fenix.trackingprotection.BlockedTrackerCategory.SOCIAL_MEDIA_TRACKERS
import org.mozilla.fenix.trackingprotection.BlockedTrackerCategory.SUSPECTED_FINGERPRINTERS
import org.mozilla.fenix.trackingprotection.BlockedTrackerCategory.TRACKING_CONTENT
import org.mozilla.fenix.utils.Settings

class BlockedTrackerCategoryTest {

    @Test
    fun `GIVEN standard mode WHEN getting the blocked categories THEN every category except tracking content is blocked`() {
        assertEquals(
            listOf(
                SOCIAL_MEDIA_TRACKERS,
                COOKIES,
                CRYPTOMINERS,
                KNOWN_FINGERPRINTERS,
                REDIRECT_TRACKERS,
                SUSPECTED_FINGERPRINTERS,
            ),
            TrackingProtectionMode.STANDARD.blockedCategories(customSettings()),
        )
    }

    @Test
    fun `GIVEN strict mode WHEN getting the blocked categories THEN every category is blocked`() {
        assertEquals(
            BlockedTrackerCategory.entries,
            TrackingProtectionMode.STRICT.blockedCategories(customSettings()),
        )
    }

    @Test
    fun `GIVEN custom mode WHEN every setting is on THEN every category is blocked`() {
        assertEquals(
            BlockedTrackerCategory.entries,
            TrackingProtectionMode.CUSTOM.blockedCategories(
                customSettings(*BlockedTrackerCategory.entries.toTypedArray())
            ),
        )
    }

    @Test
    fun `GIVEN custom mode WHEN every setting is off THEN only social media trackers are blocked`() {
        assertEquals(
            listOf(SOCIAL_MEDIA_TRACKERS),
            TrackingProtectionMode.CUSTOM.blockedCategories(customSettings()),
        )
    }

    @Test
    fun `GIVEN custom mode WHEN a single setting is on THEN only its category is blocked with social media trackers`() {
        (BlockedTrackerCategory.entries - SOCIAL_MEDIA_TRACKERS).forEach { category ->
            assertEquals(
                listOf(SOCIAL_MEDIA_TRACKERS, category),
                TrackingProtectionMode.CUSTOM.blockedCategories(customSettings(category)),
            )
        }
    }

    @Test
    fun `WHEN showing the cookies category THEN it uses the total cookie protection text`() {
        assertEquals(R.string.etp_cookies_title_2, COOKIES.titleRes)
        assertEquals(R.string.etp_cookies_description_2, COOKIES.descriptionRes)
    }

    private fun customSettings(vararg blocked: BlockedTrackerCategory): Settings = mockk {
        every { blockCookiesInCustomTrackingProtection } returns (COOKIES in blocked)
        every { blockCryptominersInCustomTrackingProtection } returns (CRYPTOMINERS in blocked)
        every { blockFingerprintersInCustomTrackingProtection } returns (KNOWN_FINGERPRINTERS in blocked)
        every { blockTrackingContentInCustomTrackingProtection } returns (TRACKING_CONTENT in blocked)
        every { blockRedirectTrackersInCustomTrackingProtection } returns (REDIRECT_TRACKERS in blocked)
        every { blockSuspectedFingerprintersInCustomTrackingProtection } returns (SUSPECTED_FINGERPRINTERS in blocked)
    }
}
