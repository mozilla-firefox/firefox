/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.tests

import android.Manifest
import android.os.Build
import androidx.core.net.toUri
import androidx.test.filters.SdkSuppress
import androidx.test.rule.GrantPermissionRule
import mozilla.components.support.ktx.util.PromptAbuserDetector
import org.junit.After
import org.junit.Before
import org.junit.Ignore
import org.junit.Rule
import org.junit.Test
import org.mozilla.fenix.customannotations.Critical
import org.mozilla.fenix.customannotations.SmokeTest
import org.mozilla.fenix.helpers.TestAssetHelper.downloadPageAsset
import org.mozilla.fenix.helpers.TestAssetHelper.getGenericAsset
import org.mozilla.fenix.helpers.TestAssetHelper.storageCheckPageAsset
import org.mozilla.fenix.helpers.TestAssetHelper.storageWritePageAsset
import org.mozilla.fenix.ui.efficiency.helpers.BaseTest
import org.mozilla.fenix.ui.efficiency.selectors.BrowserPageSelectors
import org.mozilla.fenix.ui.efficiency.selectors.DownloadsSelectors
import org.mozilla.fenix.ui.efficiency.selectors.HistorySelectors
import org.mozilla.fenix.ui.efficiency.selectors.SettingsSiteSettingsExceptionsSelectors
import org.mozilla.fenix.ui.efficiency.selectors.SitePermissionsSelectors
import org.mozilla.fenix.ui.efficiency.selectors.UnifiedTrustPanelSelectors

class SettingsDeleteBrowsingDataTest : BaseTest() {

    // deleteSitePermissionsDataTest grants camera/microphone/location at process start so the page's getUserMedia and
    // geolocation calls raise Fenix's own site-permission prompt instead of the OS runtime dialog. Harmless to the
    // other tests in this class, which raise no permission prompts.
    @get:Rule
    val grantPermissionRule: GrantPermissionRule =
        GrantPermissionRule.grant(
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.CAMERA,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.ACCESS_FINE_LOCATION,
        )

    // deleteSitePermissionsDataTest raises several prompts in a row; without this the later ones are suppressed as
    // abuse and read as missing prompts.
    @Before
    fun disablePromptAbuseDetection() {
        PromptAbuserDetector.validationsEnabled = false
    }

    @After
    fun reenablePromptAbuseDetection() {
        PromptAbuserDetector.validationsEnabled = true
    }

    @Ignore(
        "Covered by verifyNavigationReachability[1: SettingsDeleteBrowsingDataPage (TBD) — Navigation Reachability]"
    )
    @Test
    fun verifyTheDeleteBrowsingDataSectionTest() {
        on.settingsDeleteBrowsingData.navigateToPage()
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/353531
    @SmokeTest
    @Test
    fun deleteOpenTabsBrowsingDataTest() {
        val defaultWebPage = mockWebServer.getGenericAsset(1)

        on.browserPage.navigateToPage(defaultWebPage.url.toString())

        on.settingsDeleteBrowsingData
            .navigateToPage()
            .verifyAllCheckBoxesAreChecked()
            .selectOnlyOpenTabsCheckBox()
            .clickDeleteBrowsingDataButton()
            .verifyDeleteBrowsingDataDialog()
            .clickDialogCancelButton()
            .verifyOpenTabsCheckBox(true)
            .clickDeleteBrowsingDataButton()
            .verifyDeleteBrowsingDataDialog()
            .confirmDeletionAndAssertSnackbar()
            .verifyOpenTabsDetails("0")

        on.tabDrawer.navigateToPage().verifyNoOpenTabsInNormalBrowsing()
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/378864
    @SmokeTest
    @Test
    fun deleteBrowsingHistoryTest() {
        val genericPage = mockWebServer.getGenericAsset(1)

        on.browserPage.navigateToPage(genericPage.url.toString())

        on.settingsDeleteBrowsingData
            .navigateToPage()
            .verifyBrowsingHistoryDetails("1")
            .selectOnlyBrowsingHistoryCheckBox()
            .clickDeleteBrowsingDataButton()
            .verifyDeleteBrowsingDataDialog()
            .clickDialogCancelButton()
            .verifyBrowsingHistoryCheckBox(true)
            .clickDeleteBrowsingDataButton()
            .verifyDeleteBrowsingDataDialog()
            .confirmDeletionAndAssertSnackbar()
            .verifyBrowsingHistoryDetails("0")

        on.history.navigateToPage().mozVerifyElementsByGroup(HistorySelectors.Group.EMPTY_HISTORY_MENU_VIEW)
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/416041
    @SmokeTest
    @Test
    fun deleteCookiesAndSiteDataTest() {
        val genericPage = mockWebServer.getGenericAsset(1)
        val storageWritePage = mockWebServer.storageWritePageAsset.url.toString()
        val storageCheckPage = mockWebServer.storageCheckPageAsset.url.toString()

        // Browse a generic page first so GeckoView is loaded on a fresh run.
        on.browserPage.navigateToPage(genericPage.url.toString())

        on.browserPage
            .navigateToPage(storageWritePage, forceNavigation = true)
            .verifyPageContent("No cookies set")
            .clickPageObjectUntilContent(
                BrowserPageSelectors.SET_COOKIES_WEB_BUTTON,
                storageWritePage,
                "user=android",
            )

        on.browserPage
            .navigateToPage(storageCheckPage, forceNavigation = true)
            .verifyPageContent("Session storage has value")
            .verifyPageContent("Local storage has value")

        on.settingsDeleteBrowsingData
            .navigateToPage()
            .selectOnlyCookiesCheckBox()
            .clickDeleteBrowsingDataButton()
            .verifyDeleteBrowsingDataDialog()
            .clickDialogCancelButton()
            .verifyCookiesCheckBox(true)
            .clickDeleteBrowsingDataButton()
            .verifyDeleteBrowsingDataDialog()
            .confirmDeletionAndAssertSnackbar()

        on.browserPage
            .navigateToPage(storageCheckPage, forceNavigation = true)
            .verifyPageContent("Session storage empty")
            .verifyPageContent("Local storage empty")

        on.browserPage.navigateToPage(storageWritePage, forceNavigation = true).verifyPageContent("No cookies set")
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/1243095
    @Critical
    @Test
    fun deleteDownloadsDataTest() {
        val downloadTestPage = mockWebServer.downloadPageAsset.url.toString()
        val downloadFile = "zip_small.zip"

        on.browserPage
            .navigateToPage(downloadTestPage)
            .clickDownloadLink(downloadFile, downloadTestPage)
            .verifyDownloadPrompt()
            .clickDownloadPromptConfirmButton()

        on.downloads.navigateToPage().verifyDownloadedFileExistsInDownloadsList(downloadFile)

        on.settingsDeleteBrowsingData
            .navigateToPage()
            .verifyAllCheckBoxesAreChecked()
            .selectOnlyDownloadsCheckBox()
            .clickDeleteBrowsingDataButton()
            .verifyDeleteBrowsingDataDialog()
            .clickDialogCancelButton()
            .verifyDownloadsCheckBox(true)
            .clickDeleteBrowsingDataButton()
            .verifyDeleteBrowsingDataDialog()
            .confirmDeletionAndAssertSnackbar()

        on.downloads.navigateToPage().mozVerifyElementsByGroup(DownloadsSelectors.Group.EMPTY_DOWNLOADS)
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/416043
    @Critical
    @SdkSuppress(minSdkVersion = Build.VERSION_CODES.P)
    @Test
    fun deleteSitePermissionsDataTest() {
        val permissionsTestPage = "https://mozilla-mobile.github.io/testapp/v2.0/permissions"
        // Derived from the URL so they cannot drift; the origin is built from the authority so it keeps a port if one
        // ever appears where scheme + host would drop it.
        val host = requireNotNull(permissionsTestPage.toUri().host) { "no host in $permissionsTestPage" }
        val origin = permissionsTestPage.toUri().let { "${it.scheme}://${it.authority}" }

        on.browserPage.navigateToPage(permissionsTestPage)

        // Create a persistent exception per permission: notifications are remembered automatically, while
        // camera/microphone and location need the "remember decision" checkbox. Allow some and deny some.
        on.browserPage.mozClick(
            SitePermissionsSelectors.PAGE_PERMISSION_BUTTON("notify", "Open notifications dialogue")
        )
        on.browserPage
            .mozVerify(SitePermissionsSelectors.NOTIFICATIONS_PERMISSION_PROMPT(host))
            .mozClick(SitePermissionsSelectors.PAGE_PERMISSION_DIALOG_ALLOW_BUTTON)

        on.browserPage.mozClick(SitePermissionsSelectors.PAGE_PERMISSION_BUTTON("audioVideo", "Camera & Microphone"))
        on.browserPage
            .mozVerify(SitePermissionsSelectors.AUDIO_VIDEO_PERMISSION_PROMPT(host))
            .mozClick(SitePermissionsSelectors.PAGE_PERMISSION_REMEMBER_DECISION_CHECKBOX)
            .mozClick(SitePermissionsSelectors.PAGE_PERMISSION_DIALOG_ALLOW_BUTTON)

        on.browserPage.mozClick(SitePermissionsSelectors.PAGE_PERMISSION_BUTTON("location", "Get Location"))
        on.browserPage
            .mozVerify(SitePermissionsSelectors.LOCATION_PERMISSION_PROMPT(host))
            .mozClick(SitePermissionsSelectors.PAGE_PERMISSION_REMEMBER_DECISION_CHECKBOX)
            .mozClick(SitePermissionsSelectors.PAGE_PERMISSION_DIALOG_DENY_BUTTON)

        // Site info panel lists the created permissions under "Permissions".
        on.unifiedTrustPanel.navigateToPage()
        on.unifiedTrustPanel.mozVerifyElementsByGroup(UnifiedTrustPanelSelectors.Group.WEBSITE_PERMISSIONS)

        // Settings lists the site under Site permissions exceptions (one row, however many permissions were set).
        on.settingsSiteSettingsExceptions
            .navigateToPage()
            .mozVerify(SettingsSiteSettingsExceptionsSelectors.EXCEPTION_ROW(origin))

        // Delete only the site permissions: Cancel leaves the selection intact, then a confirmed Delete clears it.
        on.settingsDeleteBrowsingData
            .navigateToPage()
            .selectOnlySitePermissionsCheckBox()
            .clickDeleteBrowsingDataButton()
            .verifyDeleteBrowsingDataDialog()
            .clickDialogCancelButton()
            .verifySitePermissionsCheckBox(true)
            .clickDeleteBrowsingDataButton()
            .verifyDeleteBrowsingDataDialog()
            .confirmDeletionAndAssertSnackbar()

        // Site info panel no longer shows the Permissions section once the exceptions are cleared; the clear-site-data
        // button proves the panel is open so the section's absence is a real deletion, not an unopened panel.
        on.browserPage.navigateToPage(permissionsTestPage, forceNavigation = true)
        on.unifiedTrustPanel.navigateToPage()
        on.unifiedTrustPanel.mozVerify(UnifiedTrustPanelSelectors.CLEAR_COOKIES_AND_SITE_DATA_BUTTON)
        on.unifiedTrustPanel.mozVerifyElementAbsent(UnifiedTrustPanelSelectors.PERMISSIONS_SECTION_TITLE)

        // And the exceptions list is empty.
        on.settingsSiteSettingsExceptions
            .navigateToPage()
            .mozVerify(SettingsSiteSettingsExceptionsSelectors.EMPTY_EXCEPTIONS_LIST)
    }
}
