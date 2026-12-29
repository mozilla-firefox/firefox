/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.tests

import androidx.test.filters.SdkSuppress
import mozilla.components.browser.errorpages.R as errorpagesR
import org.junit.After
import org.junit.Test
import org.mozilla.fenix.customannotations.Critical
import org.mozilla.fenix.customannotations.SmokeTest
import org.mozilla.fenix.helpers.AppAndSystemHelper.setNetworkEnabled
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.ui.efficiency.helpers.BaseTest
import org.mozilla.fenix.ui.efficiency.selectors.BrowserPageSelectors
import org.mozilla.fenix.ui.efficiency.selectors.MainMenuSelectors
import org.mozilla.fenix.ui.efficiency.selectors.SettingsTurnOnSyncSelectors

class NoNetworkAccessStartupTest : BaseTest() {

    // Restore the network; the framework won't, and leaving it off poisons later tests.
    @After
    fun reEnableNetwork() {
        setNetworkEnabled(true)
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2240723
    @Critical
    @Test
    fun testPageReloadAfterNetworkInterrupted() {
        val noInternetLabel = getStringResource(errorpagesR.string.mozac_browser_errorpages_no_internet_refresh_button)

        on.browserPage.navigateToPage("https://example.com")
        on.browserPage.verifyPageContent("Example Domain")

        setNetworkEnabled(false)

        // Reload while offline, then confirm an error page drew. Which one is racy (see
        // CONNECTION_FAILURE_ERROR_TITLE). The button label is injected before the title, so read it
        // to know which page drew, then verify that page's title.
        on.browserPage.mozClick(BrowserPageSelectors.MAIN_MENU_BUTTON)
        on.browserPage.mozClick(MainMenuSelectors.REFRESH_BUTTON)
        on.browserPage.mozVerifyElementsByGroup(BrowserPageSelectors.Group.ERROR_PAGE)
        val buttonLabel = on.browserPage.mozReadText(BrowserPageSelectors.ERROR_TRY_AGAIN_BUTTON)
        on.browserPage.mozVerify(
            if (buttonLabel == noInternetLabel) {
                BrowserPageSelectors.NO_INTERNET_CONNECTION_ERROR_TITLE
            } else {
                BrowserPageSelectors.CONNECTION_FAILURE_ERROR_TITLE
            }
        )
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2240721
    @SdkSuppress(minSdkVersion = 34)
    @SmokeTest
    @Test
    fun testSignInPageWithNoNetworkConnection() {
        setNetworkEnabled(false)

        on.settingsTurnOnSync.navigateToPage().mozClick(SettingsTurnOnSyncSelectors.USE_EMAIL_INSTEAD_BUTTON)
        on.customTabs.verifyUrl("accounts.firefox.com")
    }
}
