/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui

import androidx.compose.ui.test.junit4.v2.AndroidComposeTestRule as AndroidComposeTestRuleV2
import org.junit.Rule
import org.junit.Test
import org.mozilla.fenix.helpers.FenixTestRule
import org.mozilla.fenix.helpers.HomeActivityTestRule
import org.mozilla.fenix.helpers.TestAssetHelper.getGenericAsset
import org.mozilla.fenix.helpers.TestAssetHelper.loremIpsumAsset
import org.mozilla.fenix.helpers.perf.DetectMemoryLeaksRule
import org.mozilla.fenix.ui.robots.navigationToolbar

/**
 * Tests for verifying basic functionality of content context menus
 *
 * - Verifies Reader View entry and detection when available UI and functionality
 * - Verifies Reader View exit UI and functionality
 * - Verifies Reader View appearance controls UI and functionality
 */
class ReaderViewTest {
    @get:Rule(order = 0) val fenixTestRule: FenixTestRule = FenixTestRule()

    private val mockWebServer
        get() = fenixTestRule.mockWebServer

    @get:Rule(order = 1)
    val composeTestRule = AndroidComposeTestRuleV2(HomeActivityTestRule.withDefaultSettingsOverrides()) { it.activity }

    @get:Rule(order = 2) val memoryLeaksRule = DetectMemoryLeaksRule(composeTestRule = { composeTestRule })

    /**
     * Verify that Reader View capable pages
     *
     * - Show the toggle button in the navigation bar
     */
    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/250592
    @Test
    fun verifyReaderModePageDetectionTest() {
        val readerViewPage = mockWebServer.loremIpsumAsset
        val genericPage = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}.enterURLAndEnterToBrowser(readerViewPage.url) {}

        navigationToolbar(composeTestRule) {
                verifyReaderViewToolbarButton(true)
            }
            .enterURLAndEnterToBrowser(genericPage.url) {}
        navigationToolbar(composeTestRule) {
            verifyReaderViewToolbarButton(false)
        }
    }
}
