/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.tests

import org.junit.Test
import org.mozilla.fenix.customannotations.Critical
import org.mozilla.fenix.customannotations.SmokeTest
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.helpers.Constants
import org.mozilla.fenix.helpers.TestAssetHelper.enhancedTrackingProtectionAsset
import org.mozilla.fenix.helpers.TestAssetHelper.getGenericAsset
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTimeLong
import org.mozilla.fenix.helpers.TestHelper.appContext
import org.mozilla.fenix.helpers.TestHelper.closeApp
import org.mozilla.fenix.helpers.TestHelper.restartApp
import org.mozilla.fenix.ui.efficiency.helpers.BaseTest
import org.mozilla.fenix.ui.efficiency.selectors.BrowserPageSelectors
import org.mozilla.fenix.ui.efficiency.selectors.HomeSelectors
import org.mozilla.fenix.ui.efficiency.selectors.MainMenuSelectors
import org.mozilla.fenix.ui.efficiency.selectors.SettingsAddonsManagerSelectors
import org.mozilla.fenix.ui.efficiency.selectors.SettingsSelectors

class SettingsAddonsTest : BaseTest() {

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/561594
    @SmokeTest
    @Test
    fun verifyUBlockWorksInPrivateModeTest() {
        val addonName = "uBlock Origin"
        val webPage = "https://mozilla-mobile.github.io/testapp/"

        on.settingsAddonsManager.navigateToPage().installAddon(addonName, allowInPrivateBrowsing = true)
        on.home.navigateToPage()
        on.browserPage.navigateToPage(webPage).verifyPageContent("Lets test!")
        on.mainMenu
            .navigateToPage()
            .mozClick(MainMenuSelectors.EXTENSIONS_BUTTON)
            .mozVerify(MainMenuSelectors.EXTENSIONS_BUTTON_WITH_INSTALLED_EXTENSION(addonName))
    }

    // Converted from legacy SettingsAddonsTest.noCrashWithAddonInstalledTest
    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/561600
    @SmokeTest
    @Test
    fun noCrashWithAddonInstalledTest() {
        // Strict ETP exercises the "add-ons work with strict tracking protection" path (legacy setStrictETP).
        appContext.components.settings.setStrictETP()

        val uBlockAddon = "uBlock Origin"
        val darkReaderAddon = "Dark Reader"
        val trackingProtectionPage = mockWebServer.enhancedTrackingProtectionAsset

        on.settingsAddonsManager.navigateToPage().installAddon(uBlockAddon).installAddon(darkReaderAddon)
        on.home.navigateToPage()
        on.browserPage
            .navigateToPage(trackingProtectionPage.url.toString())
            .verifyUrl(trackingProtectionPage.url.toString())
        on.home.navigateToPage().mozClick(HomeSelectors.FIRST_TOP_SITE_ITEM)
        on.browserPage.mozVerify(BrowserPageSelectors.ENGINE_VIEW).navigateToPage()
        on.settings.navigateToPage().mozVerifyElementsByGroup(SettingsSelectors.Group.SETTINGS_VIEW)
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/875780
    @Critical
    @Test
    fun verifyTheExtensionsListTest() {
        val uBlockAddon = "uBlock Origin"
        val uBlockDescription = "Finally, an efficient wide-spectrum content blocker. Easy on CPU and memory."

        on.settingsAddonsManager
            .navigateToPage()
            .mozWaitUntilAbsent(SettingsAddonsManagerSelectors.ADD_ONS_PROGRESS_BAR, timeout = waitingTimeLong)
            .mozVerifyElementsByGroup(SettingsAddonsManagerSelectors.Group.EXTENSIONS_DEFAULT_VIEW)
        on.settingsAddonsManager.verifyRecommendedAddonRow(uBlockAddon, uBlockDescription)
        Constants.recommendedAddons.forEach { recommendedAddon ->
            on.settingsAddonsManager
                .mozVerify(SettingsAddonsManagerSelectors.ADDON_NAME(recommendedAddon), applyPreconditions = true)
                .mozVerify(
                    SettingsAddonsManagerSelectors.INSTALL_ADDON_BUTTON(recommendedAddon),
                    applyPreconditions = true,
                )
        }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/875786
    @Critical
    @Test
    fun disableAndEnabledExtensionsGloballyTest() {
        val genericURL = mockWebServer.getGenericAsset(1)
        val addonName = "uBlock Origin"

        on.settingsAddonsManager
            .navigateToPage()
            .installAddon(addonName)
            .toggleInstalledExtension(addonName, enabled = false)
        on.browserPage.navigateToPage(genericURL.url.toString())
        on.mainMenu.navigateToPage().mozVerify(MainMenuSelectors.NO_EXTENSIONS_ENABLED_BUTTON)

        closeApp(composeRule.activityRule)
        restartApp(composeRule.activityRule)

        on.browserPage.navigateToPage()
        on.mainMenu.navigateToPage().mozClick(MainMenuSelectors.NO_EXTENSIONS_ENABLED_BUTTON)
        on.settingsAddonsManager.toggleInstalledExtension(addonName, enabled = true)
        on.settingsAddonsManager.navigateToPage()
        on.browserPage.navigateToPage()
        on.mainMenu.navigateToPage().mozVerify(MainMenuSelectors.EXTENSIONS_BUTTON_WITH_INSTALLED_EXTENSION(addonName))
    }
}
