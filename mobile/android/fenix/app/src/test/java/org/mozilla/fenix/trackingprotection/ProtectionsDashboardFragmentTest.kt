/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import androidx.navigation.NavController
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.TrackingProtection
import org.mozilla.fenix.NavGraphDirections
import org.mozilla.fenix.R
import org.mozilla.fenix.helpers.FenixGleanTestRule

@RunWith(AndroidJUnit4::class)
class ProtectionsDashboardFragmentTest {

    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    @Test
    fun `WHEN clear cookies and site data is tapped THEN record the tap and open delete browsing data`() {
        val navController: NavController = mockk(relaxed = true)
        every { navController.currentDestination?.id } returns R.id.global_protections_dashboard
        assertNull(TrackingProtection.privacyReportClearCookiesTapped.testGetValue())

        ProtectionsDashboardFragment().clearCookiesAndSiteData(navController)

        assertEquals(1, TrackingProtection.privacyReportClearCookiesTapped.testGetValue()?.size)
        verify {
            navController.navigate(
                NavGraphDirections.actionGlobalDeleteBrowsingDataFragment(cookiesAndSiteDataOnly = true),
                null,
            )
        }
    }
}
