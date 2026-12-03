/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui

import androidx.compose.ui.test.junit4.v2.AndroidComposeTestRule as AndroidComposeTestRuleV2
import mozilla.components.feature.sitepermissions.SitePermissionsRules
import org.junit.Rule
import org.junit.Test
import org.mozilla.fenix.customannotations.Converted
import org.mozilla.fenix.customannotations.SmokeTest
import org.mozilla.fenix.helpers.FenixTestRule
import org.mozilla.fenix.helpers.HomeActivityTestRule
import org.mozilla.fenix.helpers.MatcherHelper.itemContainingText
import org.mozilla.fenix.helpers.MatcherHelper.itemWithText
import org.mozilla.fenix.helpers.RetryTestRule
import org.mozilla.fenix.helpers.RetryableComposeTestRule
import org.mozilla.fenix.helpers.TestAssetHelper.getGenericAsset
import org.mozilla.fenix.helpers.TestHelper.mDevice
import org.mozilla.fenix.helpers.perf.DetectMemoryLeaksRule
import org.mozilla.fenix.ui.robots.browserScreen
import org.mozilla.fenix.ui.robots.clickContextMenuItem
import org.mozilla.fenix.ui.robots.clickPageObject
import org.mozilla.fenix.ui.robots.homeScreen
import org.mozilla.fenix.ui.robots.longClickPageObject
import org.mozilla.fenix.ui.robots.navigationToolbar
import org.mozilla.fenix.ui.robots.searchScreen

class TextSelectionTest {
    @get:Rule(order = 0) val fenixTestRule: FenixTestRule = FenixTestRule()

    private val mockWebServer
        get() = fenixTestRule.mockWebServer

    @get:Rule(order = 1) val retryTestRule = RetryTestRule(3)

    @get:Rule(order = 2)
    val retryableComposeTestRule = RetryableComposeTestRule {
        AndroidComposeTestRuleV2(
            HomeActivityTestRule(
                isLocationPermissionEnabled = SitePermissionsRules.Action.BLOCKED,
                isPageLoadTranslationsPromptEnabled = false,
                // workaround for toolbar at top position by default
                // remove with https://bugzilla.mozilla.org/show_bug.cgi?id=1917640
                shouldUseBottomToolbar = true,
            )
        ) {
            it.activity
        }
    }

    private val composeTestRule
        get() = retryableComposeTestRule.current

    @get:Rule(order = 3) val memoryLeaksRule = DetectMemoryLeaksRule(composeTestRule = { composeTestRule })

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2326828
    @Test
    fun verifyCopyTextOptionTest() {
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                longClickPageObject(composeTestRule, itemContainingText("content"))
                clickContextMenuItem("Copy")
            }
            .openNavigationToolbar {}

        searchScreen(composeTestRule) {
            clickClearButton()
            longClickToolbar()
            clickPasteText()
            verifyTypedToolbarText("content", exists = true)
        }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2326829
    @Test
    fun verifyShareSelectedTextOptionTest() {
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                longClickPageObject(composeTestRule, itemWithText(genericURL.content))
            }
            .clickShareSelectedText {
                verifyAndroidShareLayout()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2326830
    @Test
    fun verifySearchTextOptionTest() {
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                longClickPageObject(composeTestRule, itemContainingText("content"))
                clickContextMenuItem("Search")
                mDevice.waitForIdle()
                verifyUrl("content")
                verifyTabCounter("2")
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2326834
    @Test
    fun verifySelectAllPDFTextOptionTest() {
        val genericURL = mockWebServer.getGenericAsset(3)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                clickPageObject(composeTestRule, itemWithText("PDF form file"))
                clickStayInAppPromptButton()
                longClickPageObject(composeTestRule, itemContainingText("Crossing"))
                clickContextMenuItem("Select all")
                clickContextMenuItem("Copy")
            }

        browserScreen(composeTestRule) {
            longClickToolbar()
            clickDisplayModeToolbarContextMenuItem("Paste")
        }
        searchScreen(composeTestRule) {
            verifyTypedToolbarText(
                "Washington Crossing the Delaware Wikipedia linkName: Android",
                exists = true,
            )
        }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/243839
    @Converted(
        replacedBy = ["org.mozilla.fenix.ui.efficiency.tests.TextSelectionTest#verifyCopyPDFTextOptionTest"],
        bug = 2063396,
        since = "2026-08",
    )
    @SmokeTest
    @Test
    fun verifyCopyPDFTextOptionTest() {
        val genericURL = mockWebServer.getGenericAsset(3)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                clickPageObject(composeTestRule, itemContainingText("PDF form file"))
                clickStayInAppPromptButton()
                longClickPageObject(composeTestRule, itemContainingText("Crossing"))
                clickContextMenuItem("Copy")
            }
            .openNavigationToolbar {}
        searchScreen(retryableComposeTestRule.current) {
            clickClearButton()
            verifySearchBarPlaceholder("Search or enter address")
            longClickToolbar()
            clickContextMenuItem("Paste")
            verifyTypedToolbarText("Crossing", exists = true)
        }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2326835
    @Test
    fun verifyShareSelectedPDFTextOptionTest() {
        val genericURL = mockWebServer.getGenericAsset(3)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                clickPageObject(composeTestRule, itemWithText("PDF form file"))
                clickStayInAppPromptButton()
                longClickPageObject(composeTestRule, itemContainingText("Crossing"))
            }
            .clickShareSelectedText {
                verifyAndroidShareLayout()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2326837
    @Test
    fun verifyPrivateSearchPDFTextOptionTest() {
        val genericURL = mockWebServer.getGenericAsset(3)

        homeScreen(composeTestRule) {}.togglePrivateBrowsingMode()

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                clickPageObject(composeTestRule, itemWithText("PDF form file"))
                clickStayInAppPromptButton()
                longClickPageObject(composeTestRule, itemContainingText("Crossing"))
                clickContextMenuItem("Private Search")
                verifyUrl("Crossing")
                verifyTabCounter("2", isPrivateBrowsingEnabled = true)
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2326813
    @Test
    fun verifyUrlBarTextSelectionOptionsTest() {
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}.enterURLAndEnterToBrowser(genericURL.url) {}.openNavigationToolbar {}
        searchScreen(retryableComposeTestRule.current) {
            longClickToolbar()
            verifyTextSelectionOptions("Copy", "Cut")
        }
    }

    @Test
    fun verifyUrlBarTextSelectionOptionsWithinAddressBarInFocusedModeTest() {
        composeTestRule.activityRule.applySettingsExceptions { it.showAddressBarInFocusMode = true }
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}.enterURLAndEnterToBrowser(genericURL.url) {}.openNavigationToolbar {}
        searchScreen(retryableComposeTestRule.current) {
            clickEditUrlButton()
            longClickToolbar()
            verifyTextSelectionOptions("Copy", "Cut")
        }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2326814
    @Test
    fun verifyCopyUrlBarTextSelectionOptionTest() {
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}.enterURLAndEnterToBrowser(genericURL.url) {}.openNavigationToolbar {}
        searchScreen(retryableComposeTestRule.current) {
            // open floating toolbar
            longClickToolbar()
            // long click selects only the touched word, which is wherever the centre of the
            // rendered URL falls. "Select all" widens it to the whole URL
            clickContextMenuItem("Select all")
            // select all also dismisses the floating toolbar, so long click again
            // to bring the toolbar back with the selection intact.
            longClickToolbar()
            clickContextMenuItem("Copy")
            clickClearButton()
            verifySearchBarPlaceholder("Search or enter address")
            longClickToolbar()
            clickContextMenuItem("Paste")
            verifyTypedToolbarText(genericURL.url.toString(), exists = true)
        }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2326815
    @Test
    fun verifyCutUrlBarTextSelectionOptionTest() {
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}.enterURLAndEnterToBrowser(genericURL.url) {}.openNavigationToolbar {}
        searchScreen(retryableComposeTestRule.current) {
            longClickToolbar()
            // See verifyCopyUrlBarTextSelectionOptionTest for why the selection is widened and the toolbar reopened.
            clickContextMenuItem("Select all")
            longClickToolbar()
            clickContextMenuItem("Cut")
            verifySearchBarPlaceholder("Search or enter address")
            longClickToolbar()
            clickContextMenuItem("Paste")
            verifyTypedToolbarText(genericURL.url.toString(), exists = true)
        }
    }
}
