/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

@file:Suppress("DEPRECATION")

package org.mozilla.fenix.ui

import androidx.compose.ui.test.junit4.v2.AndroidComposeTestRule as AndroidComposeTestRuleV2
import androidx.test.rule.ActivityTestRule
import org.junit.Ignore
import org.junit.Rule
import org.junit.Test
import org.mozilla.fenix.IntentReceiverActivity
import org.mozilla.fenix.R
import org.mozilla.fenix.customannotations.Converted
import org.mozilla.fenix.customannotations.SkipLeaks
import org.mozilla.fenix.customannotations.SmokeTest
import org.mozilla.fenix.helpers.AppAndSystemHelper.clickSystemHomeScreenShortcutAddButton
import org.mozilla.fenix.helpers.Constants
import org.mozilla.fenix.helpers.DataGenerationHelper.createCustomTabIntent
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.helpers.FenixTestRule
import org.mozilla.fenix.helpers.HomeActivityIntentTestRule
import org.mozilla.fenix.helpers.MatcherHelper
import org.mozilla.fenix.helpers.MatcherHelper.itemContainingText
import org.mozilla.fenix.helpers.MockBrowserDataHelper.createBookmarkItem
import org.mozilla.fenix.helpers.TestAssetHelper.articleSummaryAsset
import org.mozilla.fenix.helpers.TestAssetHelper.firstForeignWebPageAsset
import org.mozilla.fenix.helpers.TestAssetHelper.getGenericAsset
import org.mozilla.fenix.helpers.TestAssetHelper.pdfFormAsset
import org.mozilla.fenix.helpers.TestAssetHelper.refreshAsset
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTimeVeryShort
import org.mozilla.fenix.helpers.TestHelper.closeApp
import org.mozilla.fenix.helpers.TestHelper.exitMenu
import org.mozilla.fenix.helpers.TestHelper.restartApp
import org.mozilla.fenix.helpers.TestHelper.verifySnackBarText
import org.mozilla.fenix.helpers.TestHelper.waitForAppWindowToBeUpdated
import org.mozilla.fenix.helpers.TestHelper.waitUntilSnackbarGone
import org.mozilla.fenix.helpers.perf.DetectMemoryLeaksRule
import org.mozilla.fenix.ui.robots.browserScreen
import org.mozilla.fenix.ui.robots.clickPageObject
import org.mozilla.fenix.ui.robots.customTabScreen
import org.mozilla.fenix.ui.robots.homeScreen
import org.mozilla.fenix.ui.robots.navigationToolbar

class MainMenuTest {
    @get:Rule(order = 0) val fenixTestRule: FenixTestRule = FenixTestRule()

    private val mockWebServer
        get() = fenixTestRule.mockWebServer

    @get:Rule(order = 1)
    val composeTestRule =
        AndroidComposeTestRuleV2(
            HomeActivityIntentTestRule(
                skipOnboarding = true,
                isPageLoadTranslationsPromptEnabled = false,
            )
        ) {
            it.activity
        }

    @get:Rule
    val intentReceiverActivityTestRule =
        ActivityTestRule(
            IntentReceiverActivity::class.java,
            true,
            false,
        )

    @get:Rule(order = 2) val memoryLeaksRule = DetectMemoryLeaksRule(composeTestRule = { composeTestRule })

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080138
    @Converted(
        replacedBy = ["org.mozilla.fenix.ui.efficiency.tests.MainMenuTest#verifyTheDownloadsMenuItemTest"],
        bug = 2041282,
        since = "2026-05",
    )
    @SmokeTest
    @Test
    fun verifyTheDownloadsMenuItemTest() {
        val testPage = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(testPage.url) {}
            .openThreeDotMenu {}
            .clickDownloadsButton {
                verifyEmptyDownloadsList()
                exitMenu()
            }
            .exitDownloadsManagerToBrowser {
                verifyPageContent(testPage.content)
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080151
    @Converted(
        replacedBy =
            [
                "org.mozilla.fenix.ui.efficiency.tests.MainMenuTest#verifyRecommendedExtensionsListWhileNoExtensionIsInstalledTest"
            ],
        bug = 2060288,
        since = "2026-08",
    )
    @SmokeTest
    @Test
    fun verifyRecommendedExtensionsListWhileNoExtensionIsInstalledTest() {
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                verifyPageContent(genericURL.content)
            }
            .openThreeDotMenu {
                verifyTryRecommendedExtensionButton()
            }
            .clickExtensionsButton {
                verifyRecommendedAddonsViewFromRedesignedMainMenu(composeTestRule)
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080160
    @Converted(
        replacedBy =
            [
                "org.mozilla.fenix.ui.efficiency.tests.MainMenuTest#verifyTheExtensionsMenuListAfterRemovingAnExtensionTest"
            ],
        bug = 2061643,
        since = "2026-08",
    )
    @SmokeTest
    @Test
    fun verifyTheExtensionsMenuListAfterRemovingAnExtensionTest() {
        var recommendedExtensionTitle = ""
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                verifyPageContent(genericURL.content)
            }
            .openThreeDotMenu {
                verifyTryRecommendedExtensionButton()
            }
            .clickExtensionsButton {
                recommendedExtensionTitle = installRecommendedAddon(composeTestRule)
                verifyAddonPermissionPrompt(recommendedExtensionTitle)
                acceptPermissionToInstallAddon()
                verifyAddonInstallCompletedPrompt(recommendedExtensionTitle)
                closeAddonInstallCompletePrompt()
            }

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {}
            .openThreeDotMenu {}
            .clickExtensionsButton {
                clickManageExtensionsButtonFromRedesignedMainMenu(composeTestRule)
            }
            .openDetailedMenuForAddon(recommendedExtensionTitle) {}
            .removeAddon(composeTestRule.activityRule) {}
            .goBackToHomeScreen {}
        browserScreen(composeTestRule) {}
            .openThreeDotMenu {
                verifyTryRecommendedExtensionButton()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080163
    @Converted(
        replacedBy =
            [
                "org.mozilla.fenix.ui.efficiency.tests.MainMenuTest#verifyTheExtensionsMenuListAfterRemovingAnExtensionTest"
            ],
        bug = 2061643,
        since = "2026-08",
    )
    @SmokeTest
    @Test
    fun verifyTheManageExtensionsItemTest() {
        var recommendedExtensionTitle = ""
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                verifyPageContent(genericURL.content)
            }
            .openThreeDotMenu {
                verifyTryRecommendedExtensionButton()
            }
            .clickExtensionsButton {
                recommendedExtensionTitle = installRecommendedAddon(composeTestRule)
                verifyAddonPermissionPrompt(recommendedExtensionTitle)
                acceptPermissionToInstallAddon()
                verifyAddonInstallCompletedPrompt(recommendedExtensionTitle)
                closeAddonInstallCompletePrompt()
            }
        browserScreen(composeTestRule) {
                waitForPageToLoad()
            }
            .openThreeDotMenu {
                waitForAppWindowToBeUpdated()
            }
            .clickExtensionsButton {
                clickManageExtensionsButtonFromRedesignedMainMenu(composeTestRule)
                verifyAddonsListIsDisplayed(shouldBeDisplayed = true)
                verifyAddonIsInstalled(recommendedExtensionTitle)
                verifyEnabledTitleDisplayed()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080129
    @Converted(
        replacedBy = ["org.mozilla.fenix.ui.efficiency.tests.MainMenuTest#verifyTheBookmarkPageMenuOptionTest"],
        bug = 2041282,
        since = "2026-05",
    )
    @SmokeTest
    @Test
    fun verifyTheBookmarkPageMenuOptionTest() {
        val testPage = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(testPage.url) {}
            .openThreeDotMenu {}
            .clickBookmarkThisPageButton {}
            .openThreeDotMenu {}
            .clickEditBookmarkButton {
                verifyEditBookmarksView()
                clickDeleteBookmarkButtonInEditMode()
            }
        browserScreen(composeTestRule) {}
            .openThreeDotMenu {
                verifyBookmarkThisPageButton()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080113
    @Converted(
        replacedBy = ["org.mozilla.fenix.ui.efficiency.tests.MainMenuTest#verifyTheAddToHomeScreenSubMenuOptionTest"],
        bug = 2052183,
        since = "2026-07",
    )
    @SmokeTest
    @Test
    fun verifyTheAddToShortcutsSubMenuOptionTest() {
        val testPage = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(testPage.url) {
                verifyPageContent(testPage.content)
            }
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickAddToShortcutsButton {
                verifySnackBarText(getStringResource(R.string.snackbar_added_to_shortcuts))
            }
            .goToHomescreen {
                verifyExistingTopSitesTabs(testPage.title)
            }
            .openTopSiteTabWithTitle(testPage.title) {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickRemoveFromShortcutsButton {
                composeTestRule.waitForIdle()
            }
            .goToHomescreen {
                verifyNotExistingTopSiteItem(testPage.title)
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080114
    @Converted(
        replacedBy = ["org.mozilla.fenix.ui.efficiency.tests.MainMenuTest#verifyTheAddToHomeScreenSubMenuOptionTest"],
        bug = 2051566,
        since = "2026-06",
    )
    @SmokeTest
    @Test
    fun verifyTheAddToHomeScreenSubMenuOptionTest() {
        val testPage = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(testPage.url) {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickAddToHomeScreenButton {
                clickCancelShortcutButton()
            }
        browserScreen(composeTestRule) {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickAddToHomeScreenButton {
                clickAddShortcutButton()
                clickSystemHomeScreenShortcutAddButton()
            }
            .openHomeScreenShortcut(testPage.title) {
                verifyPageContent(testPage.content)
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080111
    @Converted(
        replacedBy = ["org.mozilla.fenix.ui.efficiency.tests.MainMenuTest#verifyTheTranslatePageSubMenuOptionTest"],
        bug = 2049332,
        since = "2026-07",
    )
    @SmokeTest
    @Test
    fun verifyTheTranslatePageSubMenuOptionTest() {
        val testPage = mockWebServer.firstForeignWebPageAsset

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(testPage.url) {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickTranslateButton {
                verifyTranslationSheetIsDisplayed(isDisplayed = true)
            }
            .clickTranslateButton {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickTranslatedButton {
                verifyTranslationSheetIsDisplayed(isDisplayed = true)
            }
            .clickShowOriginalButton {
                verifyPageContent(testPage.content)
            }
            .openThreeDotMenu {
                clickTheMoreButton()
                verifyTranslatePageButton()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080128
    @Converted(
        replacedBy = ["org.mozilla.fenix.ui.efficiency.tests.MainMenuTest#verifyTheShareButtonTest"],
        bug = 2057218,
        since = "2026-07",
    )
    @SmokeTest
    @Test
    fun verifyTheShareButtonTest() {
        val testPage = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(testPage.url) {
                verifyPageContent(testPage.content)
            }
            .openThreeDotMenu {}
            .clickShareButton {
                verifyShareTabLayout()
                verifySharingWithSelectedApp(
                    appName = Constants.GMAIL_APP_NAME,
                    content = testPage.url.toString(),
                    subject = testPage.title,
                )
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080156
    @Converted(
        replacedBy = ["org.mozilla.fenix.ui.efficiency.tests.MainMenuTest#verifyTheExtensionInstallationTest"],
        bug = 2062245,
        since = "2026-08",
    )
    @SmokeTest
    @Test
    fun verifyTheExtensionInstallationTest() {
        var recommendedExtensionTitle = ""
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                verifyPageContent(genericURL.content)
            }
            .openThreeDotMenu {
                verifyTryRecommendedExtensionButton()
            }
            .clickExtensionsButton {
                recommendedExtensionTitle = installRecommendedAddon(composeTestRule)
                acceptPermissionToInstallAddon()
                verifyAddonInstallCompletedPrompt(recommendedExtensionTitle)
                closeAddonInstallCompletePrompt()
            }
        browserScreen(composeTestRule) {}
            .openThreeDotMenu {}
            .clickExtensionsButton {
                verifyExtensionsButtonWithInstalledExtension(recommendedExtensionTitle)
                verifyDiscoverMoreExtensionsButton(composeTestRule, isDisplayed = false)
                verifyManageExtensionsButtonFromRedesignedMainMenu(composeTestRule, isDisplayed = true)
                verifyInstalledExtension(composeTestRule, recommendedExtensionTitle)
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080181
    @Converted(
        replacedBy = ["org.mozilla.fenix.ui.efficiency.tests.MainMenuTest#verifyTheHomePageSettingsMenuItemTest"],
        bug = 2062245,
        since = "2026-08",
    )
    @SmokeTest
    @Test
    fun verifyTheHomePageSettingsMenuItemTest() {
        homeScreen(composeTestRule) {}
            .openThreeDotMenu {}
            .clickSettingsButton {
                verifySettingsToolbar()
            }
            .goBack(composeTestRule) {
                verifyHomeWordmark()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080898
    @Test
    fun verifyTheFindInPageOptionInPDFsTest() {
        val testPage = mockWebServer.getGenericAsset(3)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(testPage.url) {
                clickPageObject(composeTestRule, MatcherHelper.itemWithText("PDF form file"))
                clickPageObject(composeTestRule, itemContainingText("Stay in"))
            }
            .openThreeDotMenu {}
            .clickFindInPageButton {
                verifyFindInPageNextButton()
                verifyFindInPagePrevButton()
                verifyFindInPageCloseButton()
                enterFindInPageQuery("l")
                verifyFindInPageResult("1/2")
                clickFindInPageNextButton()
                verifyFindInPageResult("2/2")
                clickFindInPagePrevButton()
                verifyFindInPageResult("1/2")
            }
            .closeFindInPageWithCloseButton(composeTestRule) {
                verifyFindInPageBar(false)
            }
            .openThreeDotMenu {}
            .clickFindInPageButton {
                enterFindInPageQuery("p")
                verifyFindInPageResult("1/1")
            }
            .closeFindInPageWithBackButton(composeTestRule) {
                verifyFindInPageBar(false)
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080145
    @Test
    fun verifyTheQuitFirefoxMenuItemTest() {
        val genericURL = mockWebServer.getGenericAsset(1)

        homeScreen(composeTestRule) {}
            .openThreeDotMenu {}
            .clickSettingsButton {}
            .openSettingsSubMenuDeleteBrowsingDataOnQuit {
                verifyDeleteBrowsingOnQuitEnabled(false)
                clickDeleteBrowsingOnQuitButtonSwitch()
                verifyDeleteBrowsingOnQuitEnabled(true)
            }
            .goBack {
                verifySettingsOptionSummary("Delete browsing data on quit", "On")
            }
            .goBack(composeTestRule) {}
        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {}
            .openThreeDotMenu {
                clickTheQuitFirefoxButton()
                restartApp(composeTestRule.activityRule)
            }
        homeScreen(composeTestRule) {
            verifyHomeWordmark()
        }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080103
    @Test
    fun verifyTheDesktopSiteMenuItemInACustomTabTest() {
        val customTabPage = mockWebServer.getGenericAsset(1)

        intentReceiverActivityTestRule.launchActivity(createCustomTabIntent(customTabPage.url.toString()))

        customTabScreen(composeTestRule) {}
            .openMainMenu {
                verifySwitchToDesktopSiteButton()
                verifyDesktopSiteButtonState(isEnabled = false)
                clickSwitchToDesktopSiteButton()
            }
            .openMainMenu {
                verifyDesktopSiteButtonState(isEnabled = true)
                clickSwitchToDesktopSiteButton()
            }
            .openMainMenu {
                verifyDesktopSiteButtonState(isEnabled = false)
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080107
    @Test
    fun verifyTheClosingBehaviourWhenTappingOutsideTheCustomTabMainMenuTest() {
        val customMenuItem = "TestMenuItem"
        val customTabPage = mockWebServer.getGenericAsset(1)

        intentReceiverActivityTestRule.launchActivity(createCustomTabIntent(customTabPage.url.toString()))

        customTabScreen(composeTestRule) {}.openMainMenu {}.clickOutsideTheMainMenu {}
        customTabScreen(composeTestRule) {
            verifyCustomTabsMainMenuItems(
                customMenuItem,
                false,
                waitingTimeVeryShort,
            )
        }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/4135485
    @Test
    @SkipLeaks(reasons = ["https://bugzilla.mozilla.org/show_bug.cgi?id=2041351"])
    fun verifyTheAddBookmarkMenuItemInACustomTabTest() {
        val customTabPage = mockWebServer.getGenericAsset(1)

        intentReceiverActivityTestRule.launchActivity(createCustomTabIntent(customTabPage.url.toString()))

        customTabScreen(composeTestRule) {}
            .openMainMenu {
                verifyBookmarkThisPageButton()
                clickBookmarkThisPageButton()
                verifySnackBarText("Saved in “Bookmarks”")
                waitUntilSnackbarGone()
            }
            .openMainMenu {
                verifyEditBookmarkButton()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/4135486
    @Ignore("Disabled for recently failing due to race conditions https://bugzilla.mozilla.org/show_bug.cgi?id=2050387")
    @Test
    @SkipLeaks(reasons = ["https://bugzilla.mozilla.org/show_bug.cgi?id=2041351"])
    fun verifyTheDeleteBookmarkMenuItemInACustomTabTest() {
        val customTabPage = mockWebServer.getGenericAsset(1)
        // presume we have bookmarked the page
        createBookmarkItem(customTabPage.url.toString(), customTabPage.title, null)

        intentReceiverActivityTestRule.launchActivity(createCustomTabIntent(customTabPage.url.toString()))

        customTabScreen(composeTestRule) {}
            .openMainMenu {
                verifyEditBookmarkButton()
            }
            .clickEditBookmarkButton {
                verifyEditBookmarksView()
                clickDeleteBookmarkButtonInEditMode()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080162
    @Converted(
        replacedBy =
            [
                "org.mozilla.fenix.ui.efficiency.tests.MainMenuTest#verifyTheExtensionMenuListWhileExtensionsAreDisabledTest"
            ],
        bug = 2062245,
        since = "2026-08",
    )
    @SmokeTest
    @Test
    fun verifyTheExtensionMenuListWhileExtensionsAreDisabledTest() {
        var recommendedExtensionTitle = ""
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                verifyPageContent(genericURL.content)
            }
            .openThreeDotMenu {
                verifyTryRecommendedExtensionButton()
            }
            .clickExtensionsButton {
                recommendedExtensionTitle = installRecommendedAddon(composeTestRule)
                acceptPermissionToInstallAddon()
                verifyAddonInstallCompletedPrompt(recommendedExtensionTitle)
                closeAddonInstallCompletePrompt()
            }
        browserScreen(composeTestRule) {}
            .openThreeDotMenu {}
            .clickExtensionsButton {
                verifyExtensionsButtonWithInstalledExtension(recommendedExtensionTitle)
                clickManageExtensionsButtonFromRedesignedMainMenu(composeTestRule)
            }
            .openDetailedMenuForAddon(recommendedExtensionTitle) {
                disableExtension()
                waitUntilSnackbarGone()
            }
            .goBack {}
            .goBackToBrowser {}
            .openThreeDotMenu {
                verifyNoExtensionsEnabledButton()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080153
    @Test
    fun verifyTheDiscoverMoreExtensionsSubMenuItemTest() {
        val genericURL = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(genericURL.url) {
                verifyPageContent(genericURL.content)
            }
            .openThreeDotMenu {
                verifyTryRecommendedExtensionButton()
            }
            .clickExtensionsButton {}
            .clickDiscoverMoreExtensionsButton(composeTestRule) {
                verifyUrl("addons.mozilla.org")
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2937924
    @Ignore("https://bugzilla.mozilla.org/show_bug.cgi?id=2053348")
    @Test
    fun verifyTheWhatIsBrokenErrorMessageTest() {
        val defaultWebPage = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(defaultWebPage.url) {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickReportBrokenSiteButton {
                verifyWebCompatReporterViewItems(defaultWebPage.url.toString())
                verifyWhatIsBrokenField(composeTestRule)
                verifySendButtonIsEnabled(isEnabled = false)
                clickSiteDoesNotLoadReason(composeTestRule)
                verifyChooseReasonErrorMessageIsNotDisplayed(composeTestRule)
                verifySendButtonIsEnabled(isEnabled = true)
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2937927
    @Ignore("https://bugzilla.mozilla.org/show_bug.cgi?id=2053348")
    @Test
    fun verifyTheBrokenSiteFormSubmissionWithOptionalFieldsTest() {
        val defaultWebPage = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(defaultWebPage.url) {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickReportBrokenSiteButton {
                verifyWebCompatReporterViewItems(defaultWebPage.url.toString())
                clickSiteDoesNotLoadReason(composeTestRule)
                describeBrokenSiteProblem(problemDescription = "Prolonged page loading time")
                clickBrokenSiteFormSendButton(composeTestRule)
            }
        browserScreen(composeTestRule) {
                verifySnackBarText("Report sent")
            }
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickReportBrokenSiteButton {
                verifyWhatIsBrokenField(composeTestRule)
                verifyBrokenSiteProblem(
                    problemDescription = "Prolonged page loading time",
                    isDisplayed = false,
                )
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2937930
    @Ignore("https://bugzilla.mozilla.org/show_bug.cgi?id=2053348")
    @Test
    fun verifyThatTheBrokenSiteFormInfoPersistsTest() {
        val defaultWebPage = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(defaultWebPage.url) {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickReportBrokenSiteButton {
                verifyWebCompatReporterViewItems(defaultWebPage.url.toString())
                clickSiteDoesNotLoadReason(composeTestRule)
                describeBrokenSiteProblem(problemDescription = "Prolonged page loading time")
            }
            .closeWebCompatReporter {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickReportBrokenSiteButton {
                verifyBrokenSiteProblem(
                    problemDescription = "Prolonged page loading time",
                    isDisplayed = true,
                )
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2937931
    @Ignore("https://bugzilla.mozilla.org/show_bug.cgi?id=2053348")
    @Test
    fun verifyTheBrokenSiteFormIsEmptyWithoutSubmittingThePreviousOneTest() {
        val firstWebPage = mockWebServer.getGenericAsset(1)
        val secondWebPage = mockWebServer.getGenericAsset(2)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(firstWebPage.url) {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickReportBrokenSiteButton {
                verifyWebCompatReporterViewItems(firstWebPage.url.toString())
                clickSiteDoesNotLoadReason(composeTestRule)
                describeBrokenSiteProblem(problemDescription = "Prolonged page loading time")
            }
            .closeWebCompatReporter {}
            .openTabDrawer(composeTestRule) {}
            .openNewTab {}
            .submitQuery(secondWebPage.url.toString()) {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickReportBrokenSiteButton {
                verifyWhatIsBrokenField(composeTestRule)
                verifyBrokenSiteProblem(
                    problemDescription = "Prolonged page loading time",
                    isDisplayed = false,
                )
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2937932
    @Ignore("https://bugzilla.mozilla.org/show_bug.cgi?id=2053348")
    @Test
    fun verifyThatTheBrokenSiteFormInfoIsErasedWhenKillingTheAppTest() {
        val defaultWebPage = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(defaultWebPage.url) {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickReportBrokenSiteButton {
                verifyWebCompatReporterViewItems(defaultWebPage.url.toString())
                clickSiteDoesNotLoadReason(composeTestRule)
                describeBrokenSiteProblem(problemDescription = "Prolonged page loading time")
            }
        closeApp(composeTestRule.activityRule)
        restartApp(composeTestRule.activityRule)

        browserScreen(composeTestRule) {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickReportBrokenSiteButton {
                verifyWhatIsBrokenField(composeTestRule)
                verifyBrokenSiteProblem(
                    problemDescription = "Prolonged page loading time",
                    isDisplayed = false,
                )
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/2937933
    @Test
    fun verifyReportBrokenSiteFormNotDisplayedWhenTelemetryIsDisabledTest() {
        val defaultWebPage = mockWebServer.getGenericAsset(1)

        homeScreen(composeTestRule) {}
            .openThreeDotMenu {}
            .clickSettingsButton {}
            .openSettingsSubMenuDataCollection {
                clickUsageAndTechnicalDataToggle(composeTestRule)
                verifyUsageAndTechnicalDataToggle(composeTestRule, isChecked = false)
            }
        exitMenu()
        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(defaultWebPage.url) {}
            .openThreeDotMenu {
                clickTheMoreButton()
            }
            .clickReportBrokenSiteButton {
                waitForAppWindowToBeUpdated()
                verifyUrl("webcompat.com/issues/new")
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080173
    @Test
    fun verifyTheHistoryMenuOptionTest() {
        homeScreen(composeTestRule) {}
            .openThreeDotMenu {}
            .clickHistoryButton {
                verifyEmptyHistoryView()
            }
            .goBackToHomeScreen {
                verifyHomeComponent()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080174
    @Test
    fun verifyTheBookmarksMenuOptionTest() {
        homeScreen(composeTestRule) {}
            .openThreeDotMenu {}
            .clickBookmarksButton {
                verifyEmptyBookmarksMenuView()
            }
            .goBackToHomeScreen {
                verifyHomeComponent()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080175
    @Test
    fun verifyTheDownloadsMenuOptionTest() {
        homeScreen(composeTestRule) {}
            .openThreeDotMenu {}
            .clickDownloadsButton {
                verifyEmptyDownloadsList()
            }
            .goBackToHomeScreen {
                verifyHomeComponent()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080176
    @Test
    fun verifyThePasswordsMenuOptionTest() {
        homeScreen(composeTestRule) {}
            .openThreeDotMenu {}
            .clickPasswordsButton {
                verifySecurityPromptForLogins()
                tapSetupLater()
                verifyEmptySavedLoginsListView()
            }
            .goBack {}

        exitMenu()

        homeScreen(composeTestRule) {
            verifyHomeComponent()
        }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080177
    @Test
    fun verifyTheSignInMenuOptionTest() {
        homeScreen(composeTestRule) {}
            .openThreeDotMenu {}
            .clickSignInToSyncButton {
                verifyTurnOnSyncMenu()
            }
            .goBackToHomeScreen {
                verifyHomeComponent()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080182
    @Test
    fun verifyTheQuitMenuOptionTest() {
        homeScreen(composeTestRule) {}
            .openThreeDotMenu {}
            .clickSettingsButton {}
            .openSettingsSubMenuDeleteBrowsingDataOnQuit {
                verifyDeleteBrowsingOnQuitEnabled(false)
                clickDeleteBrowsingOnQuitButtonSwitch()
                verifyDeleteBrowsingOnQuitEnabled(true)
            }
            .goBack {
                verifySettingsOptionSummary("Delete browsing data on quit", "On")
            }
            .goBack(composeTestRule) {}
            .openThreeDotMenu {
                clickTheQuitFirefoxButton()
                restartApp(composeTestRule.activityRule)
            }
        homeScreen(composeTestRule) {
            verifyHomeComponent()
        }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080127
    @Test
    fun verifyTheRefreshButtonTest() {
        val refreshWebPage = mockWebServer.refreshAsset

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(refreshWebPage.url) {
                verifyPageContent("DEFAULT")
            }
            .openThreeDotMenu {}
            .clickRefreshButton {
                verifyPageContent("REFRESHED")
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080135
    @Test
    fun verifyTheMoreMainMenuListTest() {
        val firstTestPage = mockWebServer.firstForeignWebPageAsset

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(firstTestPage.url) {}
            .openThreeDotMenu {
                clickMoreOptionChevron()
                verifyMoreMainMenuItems()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080140
    @Test
    fun verifyTheSignInMainMenuItemTest() {
        val testPage = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(testPage.url) {}
            .openThreeDotMenu {}
            .clickSignInToSyncButton {
                verifyTurnOnSyncMenu()
            }
            .goBack {
                verifyPageContent(testPage.content)
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080144
    @Test
    fun verifyTheSettingsMainMenuItemTest() {
        val testPage = mockWebServer.getGenericAsset(1)

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(testPage.url) {}
            .openThreeDotMenu {}
            .clickSettingsButton {
                verifySettingsView()
            }
            .goBackToBrowser(composeTestRule) {
                verifyPageContent(testPage.content)
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080098
    @Test
    fun verifyTheMainMenuRefreshButtonFromCustomTabTest() {
        val customMenuItem = "TestMenuItem"
        val customTabPage = mockWebServer.refreshAsset

        intentReceiverActivityTestRule.launchActivity(
            createCustomTabIntent(
                customTabPage.url.toString(),
                customMenuItem,
            )
        )

        browserScreen(composeTestRule) {
            verifyPageContent("DEFAULT")
        }
        customTabScreen(composeTestRule) {}
            .openMainMenu {}
            .clickRefreshButton {
                verifyPageContent("REFRESHED")
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3080102
    @Test
    fun verifySwitchToDesktopSiteIsDisabledOnPDFsFromCustomTabTest() {
        val customMenuItem = "TestMenuItem"
        val customTabPDF = mockWebServer.pdfFormAsset

        intentReceiverActivityTestRule.launchActivity(
            createCustomTabIntent(
                customTabPDF.url.toString(),
                customMenuItem,
            )
        )

        browserScreen(composeTestRule) {
            clickPageObject(composeTestRule, itemContainingText("Stay in"))
            verifyPageContent(customTabPDF.content)
        }

        customTabScreen(composeTestRule) {}
            .openMainMenu {
                verifySwitchToDesktopSiteButton()
                verifyDesktopSiteButtonIsDisabled()
            }
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/4036011
    @Ignore("Will be fixed in bug 2059592")
    @SmokeTest
    @Test
    fun verifyTheMoreMainMenuSummarizePageButtonFunctionalityTest() {
        composeTestRule.activityRule.applySettingsExceptions {
            it.hasSeenShakeToSummarizeToolbarCfr = false
        }

        val articlePage = mockWebServer.articleSummaryAsset

        navigationToolbar(composeTestRule) {}
            .enterURLAndEnterToBrowser(articlePage.url) {
                waitForPageToLoad()
                clickTheDismissButtonOnSummarizeCFR()
            }
            .openThreeDotMenu {
                clickTheMoreButton()
                verifySummarizePageButton()
            }
            .clickSummarizePageButton {
                composeTestRule.waitForIdle()
                verifyTheSummarizedBottomSheet()
            }
    }
}
