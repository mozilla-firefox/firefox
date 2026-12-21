/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.tests

import org.junit.After
import org.junit.Before
import org.junit.Test
import org.mozilla.fenix.customannotations.SmokeTest
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.helpers.TestHelper.appContext
import org.mozilla.fenix.ui.efficiency.helpers.BaseTest

/**
 * Verifies the "Check Archived Version" (Wayback Machine) button on the "Address Not Found" error page. Converts
 * org.mozilla.fenix.ui.WaybackMachineErrorPageTest.
 *
 * `ww.example.com` is an IANA-reserved (RFC 2606) host that never resolves -> ERROR_UNKNOWN_HOST. The click-driven
 * archive.org flows aren't exercised here (can't be stubbed); they're covered by AppRequestInterceptorTest.
 */
class WaybackMachineErrorPageTest : BaseTest() {

    private val addressNotFoundUrl = "ww.example.com"

    @Before
    fun enableArchivedVersionButton() {
        appContext.components.settings.isWaybackMachineEnabled = true
    }

    @After
    fun disableArchivedVersionButton() {
        appContext.components.settings.isWaybackMachineEnabled = false
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/4562723
    @SmokeTest
    @Test
    fun verifyAddressNotFoundErrorPageTest() {
        on.browserPage
            .navigateToPage(addressNotFoundUrl)
            .verifyAddressNotFoundErrorPage()
            .retryFailedPageAndWaitForReload()
            .verifyAddressNotFoundErrorPage()
    }
}
