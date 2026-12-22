/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.tests

import org.junit.Test
import org.mozilla.fenix.customannotations.SmokeTest
import org.mozilla.fenix.helpers.TestAssetHelper.getGenericAsset
import org.mozilla.fenix.ui.efficiency.helpers.BaseTest
import org.mozilla.fenix.ui.efficiency.navigation.LaunchConfig
import org.mozilla.fenix.ui.efficiency.selectors.HomeSelectors
import org.mozilla.fenix.ui.efficiency.selectors.SettingsHomepageSelectors

class HomeTest : BaseTest(LaunchConfig(isPocketEnabled = false, isRecentlyVisitedFeatureEnabled = false)) {
    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/235396
    @Test
    fun homeScreenItemsTest() {
        // Given: App is loaded with default settings
        // on = AndroidComposeTestRule<HomeActivityIntentTestRule, *> with app defaults

        // When: We navigate to the Settings page and back to the Home page
        on.settings.navigateToPage()
        on.home.navigateToPage()

        // Then: the browser chrome, page components, and elements should load
        on.home.mozVerifyElementsByGroup(HomeSelectors.Group.TOP_SITES_COMPOSE)
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/1364362
    @SmokeTest
    @Test
    fun verifyContinueSectionTest() {
        val firstWebPage = mockWebServer.getGenericAsset(4)
        val secondWebPage = mockWebServer.getGenericAsset(1)

        on.browserPage.navigateToPage(firstWebPage.url.toString())
        on.home
            .navigateToPage()
            .mozVerify(HomeSelectors.CONTINUE_SECTION)
            .mozVerifyElementsByGroup(HomeSelectors.Group.CONTINUE)

        on.browserPage.navigateToPage(secondWebPage.url.toString())
        on.home
            .navigateToPage()
            .mozVerify(HomeSelectors.CONTINUE_SECTION)
            .mozVerifyElementsByGroup(HomeSelectors.Group.CONTINUE)

        on.tabDrawer.navigateToPage()
        on.tabDrawer.closeTabWithTitle(secondWebPage.title)
        on.home
            .navigateToPage()
            .mozVerify(HomeSelectors.CONTINUE_SECTION)
            .mozVerifyElementsByGroup(HomeSelectors.Group.CONTINUE)

        on.tabDrawer.navigateToPage()
        on.tabDrawer.closeTabWithTitle(firstWebPage.title)
        on.home.mozVerifyElementAbsent(HomeSelectors.CONTINUE_SECTION)
    }

    @Test
    fun removeTrackersBlockedPillByLongPressTest() {
        on.home
            .navigateToPage()
            .mozVerify(HomeSelectors.TRACKERS_BLOCKED_CARD)
            .mozLongClick(HomeSelectors.TRACKERS_BLOCKED_CARD)
            .mozClick(HomeSelectors.TRACKERS_BLOCKED_CARD_REMOVE_OPTION)
            .mozWaitUntilAbsent(HomeSelectors.TRACKERS_BLOCKED_CARD)

        on.settingsHomepage
            .navigateToPage()
            .mozVerifyOptionSwitchIsNotChecked(SettingsHomepageSelectors.PRIVACY_REPORT_SWITCH)
            .mozClick(SettingsHomepageSelectors.PRIVACY_REPORT_SWITCH)
            .mozVerifyOptionSwitchIsChecked(SettingsHomepageSelectors.PRIVACY_REPORT_SWITCH)

        on.home.navigateToPage().mozVerify(HomeSelectors.TRACKERS_BLOCKED_CARD)
    }
}
