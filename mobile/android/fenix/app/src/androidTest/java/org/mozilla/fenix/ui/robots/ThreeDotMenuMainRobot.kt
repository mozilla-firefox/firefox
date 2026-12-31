/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.robots

import android.util.Log
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ComposeTimeoutException
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.RootMatchers
import androidx.test.espresso.matcher.ViewMatchers.Visibility
import androidx.test.espresso.matcher.ViewMatchers.isDisplayed
import androidx.test.espresso.matcher.ViewMatchers.withEffectiveVisibility
import androidx.test.espresso.matcher.ViewMatchers.withId
import androidx.test.espresso.matcher.ViewMatchers.withText
import androidx.test.uiautomator.UiSelector
import mozilla.components.compose.menu.R as MozacMenuR
import org.hamcrest.Matchers.allOf
import org.mozilla.fenix.R
import org.mozilla.fenix.components.menu.MenuTestTag
import org.mozilla.fenix.helpers.Constants.LONG_CLICK_DURATION
import org.mozilla.fenix.helpers.Constants.RETRY_COUNT
import org.mozilla.fenix.helpers.Constants.TAG
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.helpers.MatcherHelper.itemContainingText
import org.mozilla.fenix.helpers.MatcherHelper.itemWithResId
import org.mozilla.fenix.helpers.MatcherHelper.itemWithText
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTime
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTimeLong
import org.mozilla.fenix.helpers.TestHelper.appName
import org.mozilla.fenix.helpers.TestHelper.mDevice
import org.mozilla.fenix.helpers.TestHelper.packageName
import org.mozilla.fenix.helpers.TestHelper.waitForAppWindowToBeUpdated
import org.mozilla.fenix.helpers.click

/** Implementation of Robot Pattern for the three dot (main) menu. */
@Suppress("ForbiddenComment")
class ThreeDotMenuMainRobot(private val composeTestRule: ComposeTestRule) {
    fun verifyShareAllTabsButton() {
        Log.i(TAG, "verifyShareAllTabsButton: Trying to verify that the \"Share all tabs\" menu button is displayed")
        shareAllTabsButton().check(matches(isDisplayed()))
        Log.i(TAG, "verifyShareAllTabsButton: Verified that the \"Share all tabs\" menu button is displayed")
    }

    fun verifyBookmarkThisPageButton() {
        Log.i(TAG, "verifyEditBookmarkButton: Trying to verify that the \"Bookmark this page\" button is visible")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_bookmark_this_page_2))
        composeTestRule.bookmarkPageButton().assertIsDisplayed()
        Log.i(TAG, "verifyEditBookmarkButton: Verified that the \"Bookmark this page\" button is visible")
    }

    fun verifyEditBookmarkButton() {
        Log.i(TAG, "clickEditBookmarkButton: Trying to verify the \"Edit bookmark\" button is displayed.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_edit_bookmark))
        composeTestRule.editBookmarkButton().assertIsDisplayed()
        Log.i(TAG, "clickEditBookmarkButton: Verified the \"Edit bookmark\" button is displayed.")
    }

    fun verifyCloseAllTabsButton() {
        Log.i(TAG, "verifyCloseAllTabsButton: Trying to verify that the \"Close all tabs\" button is visible")
        closeAllTabsButton().check(matches(withEffectiveVisibility(Visibility.VISIBLE)))
        Log.i(TAG, "verifyCloseAllTabsButton: Verified that the \"Close all tabs\" button is visible")
    }

    fun verifyCustomizeReaderViewButton(isDisplayed: Boolean) {
        waitForAppWindowToBeUpdated()
        if (isDisplayed) {
            Log.i(
                TAG,
                "verifyCloseAllTabsButton: Trying to verify that the \"Customize Reader view\" button is displayed",
            )
            composeTestRule
                .onNodeWithText(getStringResource(R.string.browser_menu_customize_reader_view_2))
                .assertIsDisplayed()
            Log.i(TAG, "verifyCloseAllTabsButton: Verified that the \"Customize Reader view\" button is displayed")
        } else {
            Log.i(
                TAG,
                "verifyCloseAllTabsButton: Trying to verify that the \"Customize Reader view\" button is not displayed",
            )
            composeTestRule
                .onNodeWithText(getStringResource(R.string.browser_menu_customize_reader_view_2))
                .assertIsNotDisplayed()
            Log.i(TAG, "verifyCloseAllTabsButton: Verified that the \"Customize Reader view\" button is not displayed")
        }
    }

    fun verifyQuitButtonExists() {
        Log.i(TAG, "verifyShareTabButton: Trying to verify that the \"Quit $appName\" button is visible")
        composeTestRule
            .onNodeWithText(getStringResource(R.string.browser_menu_delete_browsing_data_on_quit, appName))
            .assertIsDisplayed()
        Log.i(TAG, "verifyShareTabButton: Verified that the \"Quit $appName\" button is visible")
    }

    fun verifyShareTabButton() {
        Log.i(TAG, "verifyShareTabButton: Trying to verify that the \"Share all tabs\" button is visible")
        shareTabButton().check(matches(withEffectiveVisibility(Visibility.VISIBLE)))
        Log.i(TAG, "verifyShareTabButton: Verified that the \"Share all tabs\" button is visible")
    }

    fun verifySelectTabs() {
        Log.i(TAG, "verifySelectTabs: Trying to verify that the \"Select tabs\" button is visible")
        selectTabsButton().check(matches(withEffectiveVisibility(Visibility.VISIBLE)))
        Log.i(TAG, "verifySelectTabs: Verified that the \"Select tabs\" button is visible")
    }

    fun verifyRemoveFromShortcutsButton() {
        Log.i(
            TAG,
            "clickRemoveFromShortcutsButton: Trying to verify that the \"Remove from shortcuts\" button is displayed.",
        )
        composeTestRule.removeFromShortcutsButton().assertIsDisplayed()
        Log.i(TAG, "clickRemoveFromShortcutsButton: Clicked the \"Remove from shortcuts\" button is displayed.")
    }

    fun verifyShareTabsOverlay() {
        Log.i(TAG, "verifyShareTabsOverlay: Trying to verify that the share overlay site list is displayed")
        onView(withId(R.id.shared_site_list)).check(matches(isDisplayed()))
        Log.i(TAG, "verifyShareTabsOverlay: Verified that the share overlay site list is displayed")
        Log.i(TAG, "verifyShareTabsOverlay: Trying to verify that the shared tab title is displayed")
        onView(withId(R.id.share_tab_title)).check(matches(isDisplayed()))
        Log.i(TAG, "verifyShareTabsOverlay: Verified that the shared tab title is displayed")
        Log.i(TAG, "verifyShareTabsOverlay: Trying to verify that the shared tab favicon is displayed")
        onView(withId(R.id.share_tab_favicon)).check(matches(isDisplayed()))
        Log.i(TAG, "verifyShareTabsOverlay: Verified that the shared tab favicon is displayed")
        Log.i(TAG, "verifyShareTabsOverlay: Trying to verify that the shared tab url is displayed")
        onView(withId(R.id.share_tab_url)).check(matches(isDisplayed()))
        Log.i(TAG, "verifyShareTabsOverlay: Verified that the shared tab url is displayed")
    }

    fun verifySwitchToDesktopSiteButton() {
        Log.i(
            TAG,
            "verifySwitchToDesktopSiteButton: Trying to verify that the \"Switch to desktop site\" button is displayed.",
        )
        composeTestRule.desktopSiteButton().assertIsDisplayed()
        Log.i(TAG, "verifySwitchToDesktopSiteButton: Verified that the \"Switch to desktop site\" button is displayed.")
    }

    fun verifySwitchToDesktopSiteButtonIsEnabled(isEnabled: Boolean) {
        Log.i(TAG, "verifySuggestedUserName: Waiting for the \"Desktop site\" button to exist")
        composeTestRule.waitUntilAtLeastOneExists(hasText(getStringResource(R.string.browser_menu_desktop_site)))
        Log.i(TAG, "verifySuggestedUserName: Waited for the \"Desktop site\" button to exist")
        Log.i(
            TAG,
            "verifySwitchToDesktopSiteButtonIsEnabled: Trying to verify the Switch to Desktop Site button from the new main menu design is enabled.",
        )
        if (isEnabled) {
            composeTestRule.desktopSiteButton().assertIsEnabled()
            Log.i(
                TAG,
                "verifySwitchToDesktopSiteButtonIsEnabled: Verified the Switch to Desktop Site button from the new main menu design is enabled.",
            )
        } else {
            composeTestRule.desktopSiteButton().assertIsNotEnabled()
            Log.i(
                TAG,
                "verifySwitchToDesktopSiteButtonIsEnabled: Verified the Switch to Desktop Site button from the new main menu design is disabled.",
            )
        }
    }

    fun verifyDesktopSiteButtonState(isEnabled: Boolean) {
        if (isEnabled) {
            Log.i(
                TAG,
                "verifyDesktopSiteButtonState: Trying to verify that the \"Desktop site\" button is set to \"On\".",
            )
            composeTestRule.enabledDesktopSiteButton().assertIsDisplayed()
            Log.i(TAG, "verifyDesktopSiteButtonState: Verified that the \"Desktop site\" button is set to \"On\".")
        } else {
            Log.i(
                TAG,
                "verifyDesktopSiteButtonState: Trying to verify that the \"Desktop site\" button is set to \"Off\".",
            )
            composeTestRule.disabledDesktopSiteButton().assertIsDisplayed()
            Log.i(TAG, "verifyDesktopSiteButtonState: Verified that the \"Desktop site\" button is set to \"Off\".")
        }
    }

    fun verifyPageMainMenuItems() {
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify the main menu items on the web page.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Back\" button exists.")
        composeTestRule.backButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Back\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Forward\" button exists.")
        composeTestRule.forwardButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Forward\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Refresh\" button exists.")
        composeTestRule.refreshButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Refresh\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Share\" button exists.")
        composeTestRule.shareButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Share\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Bookmark page\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_bookmark_this_page_2))
        composeTestRule.bookmarkPageButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Bookmark page\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Find in page\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_find_in_page))
        composeTestRule.findInPageButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Find in page\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Desktop site\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_desktop_site))
        composeTestRule.desktopSiteButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Desktop site\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Extensions\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_extensions))
        composeTestRule.extensionsButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Extensions\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"More\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_more_settings))
        composeTestRule.moreButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"More\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"History\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.library_history))
        composeTestRule.historyButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"History\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Bookmarks\" button exists.")
        composeTestRule.bookmarksButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Bookmarks\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Downloads\" button exists.")
        composeTestRule.downloadsButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Downloads\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Passwords\" button exists.")
        composeTestRule.passwordsButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Passwords\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Sign in\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_sign_in))
        composeTestRule.signInButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Sign in\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Trying to verify that the \"Settings\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_settings))
        composeTestRule.settingsButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItems: Verified that the \"Settings\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItems: Verified the main menu items on the web page.")
    }

    fun verifyPageMainMenuItemsInLandscapeMode() {
        Log.i(
            TAG,
            "verifyPageMainMenuItemsInLandscapeMode: Trying to verify the main menu items on the web page in landscape mode.",
        )
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Trying to verify that the \"Back\" button exists.")
        composeTestRule.backButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Back\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Trying to verify that the \"Forward\" button exists.")
        composeTestRule.forwardButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Forward\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Trying to verify that the \"Refresh\" button exists.")
        composeTestRule.refreshButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Refresh\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Trying to verify that the \"Share\" button exists.")
        composeTestRule.shareButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Share\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Trying to verify that the \"Bookmark page\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_bookmark_this_page_2))
        composeTestRule.bookmarkPageButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Bookmark page\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Trying to verify that the \"Find in page\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_find_in_page))
        composeTestRule.findInPageButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Find in page\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Trying to verify that the \"Desktop site\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_desktop_site))
        composeTestRule.desktopSiteButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Desktop site\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Trying to verify that the \"Extensions\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_extensions))
        composeTestRule.extensionsButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Extensions\" button exists.")
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Trying to verify that the \"More\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_more_settings))
        composeTestRule.moreButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"More\" button exists.")
        Log.i(
            TAG,
            "verifyPageMainMenuItemsInLandscapeMode: Trying to scroll to and verify that the \"History\" button exists.",
        )
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.library_history))
        composeTestRule.historyButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"History\" button exists.")
        Log.i(
            TAG,
            "verifyPageMainMenuItemsInLandscapeMode: Trying to scroll to and verify that the \"Bookmarks\" button exists.",
        )
        composeTestRule.bookmarksButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Bookmarks\" button exists.")
        Log.i(
            TAG,
            "verifyPageMainMenuItemsInLandscapeMode: Trying to scroll to and verify that the \"Downloads\" button exists.",
        )
        composeTestRule.downloadsButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Downloads\" button exists.")
        Log.i(
            TAG,
            "verifyPageMainMenuItemsInLandscapeMode: Trying to scroll to and verify that the \"Passwords\" button exists.",
        )
        composeTestRule.passwordsButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Passwords\" button exists.")
        Log.i(
            TAG,
            "verifyPageMainMenuItemsInLandscapeMode: Trying to scroll to and verify that the \"Sign in\" button exists.",
        )
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_sign_in))
        composeTestRule.signInButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Sign in\" button exists.")
        Log.i(
            TAG,
            "verifyPageMainMenuItemsInLandscapeMode: Trying to scroll to and verify that the \"Settings\" button exists.",
        )
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_settings))
        composeTestRule.settingsButton().assertIsDisplayed()
        Log.i(TAG, "verifyPageMainMenuItemsInLandscapeMode: Verified that the \"Settings\" button exists.")
        Log.i(
            TAG,
            "verifyPageMainMenuItemsInLandscapeMode: Verified the main menu items on the web page in landscape mode.",
        )
    }

    fun verifyHomeMainMenuItems() {
        Log.i(TAG, "verifyHomeMainMenuItems: Trying to verify that the \"Make Firefox your default\" button exists.")
        verifyMakeFirefoxYourDefaultBrowserPromotionBanner()
        Log.i(TAG, "verifyHomeMainMenuItems: Verified that the \"Make Firefox your default\" button exists.")
        Log.i(TAG, "verifyHomeMainMenuItems: Trying to verify that the \"Extensions\" button exists.")
        composeTestRule.extensionsButton().assertIsDisplayed()
        Log.i(TAG, "verifyHomeMainMenuItems: Verified that the \"Extensions\" button exists.")
        Log.i(TAG, "verifyHomeMainMenuItems: Trying to verify that the \"History\" button exists.")
        composeTestRule.historyButton().assertIsDisplayed()
        Log.i(TAG, "verifyHomeMainMenuItems: Verified that the \"History\" button exists.")
        Log.i(TAG, "verifyHomeMainMenuItems: Trying to verify that the \"Bookmarks\" button exists.")
        composeTestRule.bookmarksButton().assertIsDisplayed()
        Log.i(TAG, "verifyHomeMainMenuItems: Verified that the \"Bookmarks\" button exists.")
        Log.i(TAG, "verifyHomeMainMenuItems: Trying to verify that the \"Downloads\" button exists.")
        composeTestRule.downloadsButton().assertIsDisplayed()
        Log.i(TAG, "verifyHomeMainMenuItems: Verified that the \"Downloads\" button exists.")
        Log.i(TAG, "verifyHomeMainMenuItems: Trying to verify that the \"Passwords\" button exists.")
        composeTestRule.passwordsButton().assertIsDisplayed()
        Log.i(TAG, "verifyHomeMainMenuItems: Verified that the \"Passwords\" button exists.")
        Log.i(TAG, "verifyHomeMainMenuItems: Trying to verify that the \"Sign in\" button exists.")
        composeTestRule.signInButton().assertIsDisplayed()
        Log.i(TAG, "verifyHomeMainMenuItems: Verified that the \"Sign in\" button exists.")
        Log.i(TAG, "verifyHomeMainMenuItems: Trying to verify that the \"Customize homepage\" button exists.")
        composeTestRule.customizeHomepageButton().assertIsDisplayed()
        Log.i(TAG, "verifyHomeMainMenuItems: Verified that the \"Customize homepage\" button exists.")
        Log.i(TAG, "verifyHomeMainMenuItems: Trying to verify that the \"Settings\" button exists.")
        composeTestRule.settingsButton().assertIsDisplayed()
        Log.i(TAG, "verifyHomeMainMenuItems: Verified that the \"Settings\" button exists.")
        Log.i(TAG, "verifyHomeMainMenuItems: Verified the main menu items on the home page.")
    }

    fun clickTheQuitFirefoxButton() {
        Log.i(
            TAG,
            "clickTheQuitFirefoxButton: Trying to click the \"Quit $appName\" button from the new main menu design.",
        )
        composeTestRule.quitFirefoxButton().performClick()
        Log.i(TAG, "clickTheQuitFirefoxButton: Clicked the \"Quit $appName\" button from the new main menu design.")
    }

    fun verifyTranslatePageButton() {
        Log.i(TAG, "verifyTranslatePageButton: Trying to verify that the \"Translate page\" button exists.")
        composeTestRule.translatePageButton().assertIsDisplayed()
        Log.i(TAG, "verifyTranslatePageButton: Verified that the \"Translate page\" button exists.")
    }

    fun verifyMakeFirefoxYourDefaultBrowserPromotionBanner() {
        composeTestRule
            .onNodeWithText(getStringResource(R.string.browser_menu_default_banner_title, appName))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithText(getStringResource(R.string.browser_menu_default_banner_subtitle_2))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithText(getStringResource(R.string.browser_menu_default_banner_button))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithContentDescription(getStringResource(MozacMenuR.string.mozac_menu_banner_dismiss_description))
            .assertIsDisplayed()
    }

    fun verifyMoreMainMenuItems() {
        Log.i(TAG, "verifyMoreMainMenuItems: Trying to verify the more main menu items on the web page.")
        Log.i(TAG, "verifyMoreMainMenuItems: Trying to verify that the \"Translate page\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_translate_page_2))
        composeTestRule.translatePageButton().assertIsDisplayed()
        Log.i(TAG, "verifyMoreMainMenuItems: Verified that the \"Translate page\" button exists.")
        Log.i(TAG, "verifyMoreMainMenuItems: Trying to verify that the \"Summarize page\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_summarize_page))
        composeTestRule.summarizePageButton().assertIsDisplayed()
        Log.i(TAG, "verifyMoreMainMenuItems: Verified that the \"Summarize page\" button exists.")
        Log.i(TAG, "verifyMoreMainMenuItems: Trying to verify that the \"Report broken site\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_webcompat_reporter_2))
        composeTestRule.reportBrokenSiteButton().assertIsDisplayed()
        Log.i(TAG, "verifyMoreMainMenuItems: Verified that the \"Report broken site\" button exists.")
        Log.i(TAG, "verifyMoreMainMenuItems: Trying to verify that the \"Add to shortcuts\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_add_to_shortcuts))
        composeTestRule.addToShortcutsButton().assertIsDisplayed()
        Log.i(TAG, "verifyMoreMainMenuItems: Verified that the \"Add to shortcuts\" button exists.")
        Log.i(TAG, "verifyMoreMainMenuItems: Trying to verify that the \"Add app to Home screen\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_add_to_homescreen))
        composeTestRule.addToHomeScreenButton().assertIsDisplayed()
        Log.i(TAG, "verifyMoreMainMenuItems: Verified that the \"Add app to Home screen\" button exists.")
        Log.i(TAG, "verifyMoreMainMenuItems: Trying to verify that the \"Open in app\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_open_app_link))
        composeTestRule.defaultOpenInAppButton().assertIsDisplayed()
        Log.i(TAG, "verifyMoreMainMenuItems: Verified that the \"Open in app\" button exists.")
        Log.i(TAG, "verifyMoreMainMenuItems: Trying to verify that the \"Save as PDF\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_save_as_pdf_2))
        composeTestRule.saveAsPDFButton().assertIsDisplayed()
        Log.i(TAG, "verifyMoreMainMenuItems: Verified that the \"Save as PDF\" button exists.")
        Log.i(TAG, "verifyMoreMainMenuItems: Trying to scroll to and verify that the \"Print\" button exists.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_print_2))
        composeTestRule.printContentButton().assertIsDisplayed()
        Log.i(TAG, "verifyMoreMainMenuItems: Verified that the \"Print\" button exists.")
        Log.i(TAG, "verifyMoreMainMenuItems: Verified the more main menu items on the web page.")
    }

    fun clickTheMoreButton() {
        Log.i(TAG, "clickTheMoreButton: Trying to click the \"More\" button from the new main menu design.")
        composeTestRule.moreButton().performClick()
        Log.i(TAG, "clickTheMoreButton: Clicked the \"More\" button from the new main menu design.")
        composeTestRule.waitForIdle()
        mDevice.waitForIdle()
        waitForAppWindowToBeUpdated()
    }

    fun clickMoreOptionChevron() {
        Log.i(
            TAG,
            "clickMoreOptionChevron: Trying to click the \"More option chevron\" button from the new main menu design.",
        )
        composeTestRule.moreButton().performClick()
        Log.i(TAG, "clickMoreOptionChevron: Clicked the \"More option chevron\" button from the new main menu design.")
        composeTestRule.waitForIdle()
        mDevice.waitForIdle()
        waitForAppWindowToBeUpdated()
    }

    fun clickSaveButton() {
        Log.i(TAG, "clickSaveButton: Trying to click the \"Save\" button from the new main menu design.")
        composeTestRule.saveMenuButton().performClick()
        Log.i(TAG, "clickSaveButton: Clicked the \"Save\" button from the new main menu design.")
    }

    fun verifyOpenInAppButtonIsEnabled(appName: String = "", isEnabled: Boolean) {
        Log.i(
            TAG,
            "verifyOpenInAppButtonIsEnabled: Trying to verify the Open in App button from the new main menu design is enabled.",
        )
        when (appName) {
            "" ->
                composeTestRule.defaultOpenInAppButton().apply {
                    if (isEnabled) assertIsEnabled() else assertIsNotEnabled()
                    Log.i(
                        TAG,
                        "verifyOpenInAppButtonIsEnabled: Open in App button from the new main menu design is enabled = $isEnabled.",
                    )
                }
            else ->
                composeTestRule.openInAppNameButton(appName).apply {
                    if (isEnabled) assertIsEnabled() else assertIsNotEnabled()
                    Log.i(
                        TAG,
                        "verifyOpenInAppButtonIsEnabled: Open in App button from the new main menu design is enabled = $isEnabled.",
                    )
                }
        }
    }

    fun clickOpenInAppButton(appName: String = "") {
        Log.i(TAG, "clickOpenInAppButton: Trying to click the Open in App button from the new main menu design.")
        when (appName) {
            "" -> composeTestRule.defaultOpenInAppButton().performClick()
            else -> composeTestRule.openInAppNameButton(appName).performClick()
        }
        Log.i(TAG, "clickOpenInAppButton: Clicked the Open in App button from the new main menu design.")
        mDevice.waitForIdle()
    }

    fun clickSwitchToDesktopSiteButton() {
        Log.i(TAG, "clickSwitchToDesktopSiteButton: Trying to click the \"Switch to desktop site\" button.")
        composeTestRule.desktopSiteButton().performClick()
        Log.i(TAG, "clickSwitchToDesktopSiteButton: Clicked the \"Switch to desktop site\" button.")
    }

    fun clickPrintContentButton() {
        Log.i(TAG, "clickPrintContentButton: Trying to click the \"Print…\" button.")
        composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_print_2))
        composeTestRule.printContentButton().performClick()
        Log.i(TAG, "clickPrintContentButton: Clicked the \"Print…\" button.")
    }

    fun clickTheToolsButton() {
        Log.i(TAG, "clickTheToolsButton: Trying to click the Tools menu button from the new main menu design.")
        composeTestRule.toolsMenuButton().performClick()
        composeTestRule.waitForIdle()
        Log.i(TAG, "clickTheToolsButton: Clicked the Tools menu button from the new main menu design.")
    }

    fun verifyExtensionsButtonWithInstalledExtension(extensionTitle: String) {
        Log.i(
            TAG,
            "verifyExtensionsButtonWithInstalledExtension: Trying to verify the extensions button shows: $extensionTitle",
        )
        composeTestRule.waitUntil(waitingTimeLong) {
            composeTestRule
                .onAllNodes(extensionsItem().and(hasText(extensionTitle, substring = true)))
                .fetchSemanticsNodes(atLeastOneRootRequired = false)
                .isNotEmpty()
        }
        Log.i(
            TAG,
            "verifyExtensionsButtonWithInstalledExtension: Verified the extensions button shows: $extensionTitle",
        )
    }

    fun clickExtensionActionButton(extensionTitle: String) {
        // Extension browserAction or pageAction button. On desktop they render
        // in different UI surfaces, on mobile they are in the same place.
        // The collapsed Extensions row also lists the extension title in its summary.
        val extActionButton = hasText(extensionTitle, substring = true).and(!extensionsItem())

        Log.i(TAG, "clickExtensionActionButton: Waiting for the Extensions section")
        composeTestRule.waitUntilAtLeastOneExists(extensionsItem(), waitingTimeLong)

        // The extension's action button lives inside the collapsible
        // Extensions submenu; expand it if it is not already showing.
        if (composeTestRule.onAllNodes(extActionButton).fetchSemanticsNodes(atLeastOneRootRequired = false).isEmpty()) {
            Log.i(TAG, "clickExtensionActionButton: Expanding the Extensions section")
            composeTestRule.extensionsButton().performClick()
        }

        Log.i(TAG, "clickExtensionActionButton: Waiting for the $extensionTitle action button")
        composeTestRule.waitUntilAtLeastOneExists(extActionButton, waitingTimeLong)
        Log.i(TAG, "clickExtensionActionButton: Clicking the $extensionTitle action button")
        composeTestRule.onNode(extActionButton).performClick()
    }

    fun verifyTryRecommendedExtensionButton() {
        Log.i(
            TAG,
            "verifyTryRecommendedExtensionButton: Trying to verify that the \"Extensions - Try a recommended extension\" button exists.",
        )
        composeTestRule.waitUntilAtLeastOneExists(
            extensionsItem()
                .and(hasText(getStringResource(R.string.browser_menu_try_a_recommended_extension_description))),
            waitingTimeLong,
        )
        Log.i(
            TAG,
            "verifyTryRecommendedExtensionButton: Verified that the \"Extensions - Try a recommended extension\" button exists.",
        )
    }

    fun verifyNoExtensionsEnabledButton() {
        Log.i(
            TAG,
            "verifyNoExtensionsEnabledButton: Trying to verify that the \"Extensions - Try a recommended extension\" button exists.",
        )
        composeTestRule.noExtensionsEnabledButton().assertExists()
        Log.i(
            TAG,
            "verifyNoExtensionsEnabledButton: Verified that the \"Extensions - Try a recommended extension\" button exists.",
        )
    }

    fun verifySettingsButton() {
        Log.i(TAG, "verifySettingsButton: Trying to verify that the \"Settings\" button exists.")
        composeTestRule.settingsButton().assertIsDisplayed()
        Log.i(TAG, "verifySettingsButton: Verified that the \"Settings\" button exists.")
    }

    fun verifyHistoryButton() {
        Log.i(TAG, "verifyHistoryButton: Trying to verify that the \"History\" button exists.")
        composeTestRule.historyButton().assertIsDisplayed()
        Log.i(TAG, "verifyHistoryButton: Verified that the \"History\" button exists.")
    }

    fun verifyFindInPageButton() {
        Log.i(TAG, "verifyFindInPageButton: Trying to verify that the \"Find in page\" button exists.")
        composeTestRule.findInPageButton().assertIsDisplayed()
        Log.i(TAG, "verifyFindInPageButton: Verified that the \"Find in page\" button exists.")
    }

    fun verifyAddToShortcutsButton(isDisplayed: Boolean) {
        if (isDisplayed) {
            Log.i(
                TAG,
                "verifyAddToShortcutsButton: Trying to verify that the \"Add to shortcuts\" button is displayed.",
            )
            composeTestRule.addToShortcutsButton().assertIsDisplayed()
            Log.i(TAG, "verifyAddToShortcutsButton: Verified that the \"Add to shortcuts\" button is displayed.")
        } else {
            Log.i(
                TAG,
                "verifyAddToShortcutsButton: Trying to verify that the \"Add to shortcuts\" button is not displayed.",
            )
            composeTestRule.addToShortcutsButton().assertIsNotDisplayed()
            Log.i(TAG, "verifyAddToShortcutsButton: Verified that the \"Add to shortcuts\" button is not displayed.")
        }
    }

    fun verifySummarizePageButton(isDisplayed: Boolean = true) {
        if (isDisplayed) {
            Log.i(TAG, "verifySummarizePageButton: Trying to verify that the \"Summarize page\" button is displayed.")
            composeTestRule.summarizePageButton().assertIsDisplayed()
            Log.i(TAG, "verifySummarizePageButton: Verified that the \"Summarize page\" button is displayed.")
        } else {
            Log.i(
                TAG,
                "verifySummarizePageButton: Trying to verify that the \"Summarize page\" button is not displayed.",
            )
            composeTestRule.summarizePageButton().assertIsNotDisplayed()
            Log.i(TAG, "verifySummarizePageButton: Verified that the \"Summarize page\" button is not displayed.")
        }
    }

    class Transition(private val composeTestRule: ComposeTestRule) {
        fun clickSettingsButton(
            localizedText: String = getStringResource(R.string.browser_menu_settings),
            interact: SettingsRobot.() -> Unit,
        ): SettingsRobot.Transition {
            Log.i(TAG, "clickSettingsButton: Trying to click the Settings button from the new main menu design.")
            mDevice.findObject(UiSelector().text(localizedText)).click()
            Log.i(TAG, "clickSettingsButton: Clicked the Settings button from the new main menu design.")
            composeTestRule.waitForIdle()
            mDevice.waitForIdle()
            waitForAppWindowToBeUpdated()

            SettingsRobot().interact()
            return SettingsRobot.Transition()
        }

        fun clickDownloadsButton(interact: DownloadRobot.() -> Unit): DownloadRobot.Transition {
            Log.i(TAG, "clickDownloadsButton: Trying to click the \"Download\" button from the new main menu design.")
            composeTestRule.downloadsButton().performClick()
            Log.i(TAG, "clickDownloadsButton: Clicked the \"Download\" button from the new main menu design.")

            DownloadRobot(composeTestRule).interact()
            return DownloadRobot.Transition(composeTestRule)
        }

        fun clickPasswordsButton(
            interact: SettingsSubMenuLoginsAndPasswordsSavedLoginsRobot.() -> Unit
        ): SettingsSubMenuLoginsAndPasswordsSavedLoginsRobot.Transition {
            Log.i(TAG, "clickPasswordsButton: Trying to click the \"Passwords\" button from the new main menu design.")
            composeTestRule.passwordsButton().performClick()
            Log.i(TAG, "clickPasswordsButton: Clicked the \"Passwords\" button from the new main menu design.")

            SettingsSubMenuLoginsAndPasswordsSavedLoginsRobot(composeTestRule).interact()
            return SettingsSubMenuLoginsAndPasswordsSavedLoginsRobot.Transition(composeTestRule)
        }

        fun clickSignInToSyncButton(
            interact: SettingsSignInToSyncRobot.() -> Unit
        ): SettingsSignInToSyncRobot.Transition {
            Log.i(TAG, "clickSignInToSyncButton: Trying to click \"Sign in\" main menu button")
            composeTestRule.signInButton().performClick()
            Log.i(TAG, "clickSignInToSyncButton: Clicked \"Sign in\" main menu button")

            SettingsSignInToSyncRobot().interact()
            return SettingsSignInToSyncRobot.Transition(composeTestRule)
        }

        fun clickBookmarksButton(interact: BookmarksRobot.() -> Unit): BookmarksRobot.Transition {
            Log.i(TAG, "clickBookmarksButton: Trying to click the Bookmarks button from the new main menu design.")
            itemWithText(getStringResource(R.string.library_bookmarks)).click()
            Log.i(TAG, "clickBookmarksButton: Clicked the Bookmarks button from the new main menu design.")
            composeTestRule.waitForIdle()

            BookmarksRobot(composeTestRule).interact()
            return BookmarksRobot.Transition(composeTestRule)
        }

        fun clickHistoryButton(interact: HistoryRobot.() -> Unit): HistoryRobot.Transition {
            Log.i(TAG, "clickHistoryButton: Trying to click the History button from the new main menu design.")
            composeTestRule.historyButton().performClick()
            Log.i(TAG, "clickHistoryButton: Clicked the History button from the new main menu design.")

            HistoryRobot(composeTestRule).interact()
            return HistoryRobot.Transition(composeTestRule)
        }

        fun clickBookmarkThisPageButton(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(
                TAG,
                "clickBookmarkThisPageButton: Trying to click the \"Bookmark this page\" button from the new main menu design.",
            )
            composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_bookmark_this_page_2))
            composeTestRule.bookmarkPageButton().performClick()
            Log.i(
                TAG,
                "clickBookmarkThisPageButton: Clicked the \"Bookmark this page\" button from the new main menu design.",
            )

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun clickEditBookmarkButton(interact: BookmarksRobot.() -> Unit): BookmarksRobot.Transition {
            Log.i(
                TAG,
                "clickEditBookmarkButton: Trying to click the \"Edit bookmark\" button from the new main menu design.",
            )
            composeTestRule.scrollMainMenuTo(getStringResource(R.string.browser_menu_edit_bookmark))
            composeTestRule.editBookmarkButton().performClick()
            Log.i(TAG, "clickEditBookmarkButton: Clicked the \"Edit bookmark\" button from the new main menu design.")

            BookmarksRobot(composeTestRule).interact()
            return BookmarksRobot.Transition(composeTestRule)
        }

        fun clickForwardButton(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(TAG, "clickForwardButton: Trying to click the \"Forward\" button")
            composeTestRule.forwardButton().performClick()
            Log.i(TAG, "clickForwardButton: Clicked the \"Forward\" button")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        /** Long click forward page button */
        fun longClickForwardPageButton(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(TAG, "longClickForwardPageButton: Trying to long-click the \"Forward\" button")
            composeTestRule.forwardButton().performTouchInput {
                longClick(durationMillis = LONG_CLICK_DURATION)
            }
            Log.i(TAG, "longClickForwardPageButton: long-clicked the \"Forward\" button")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun clickPreviousPageButton(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(TAG, "clickPreviousPageButton: Trying to click the \"Back\" button")
            composeTestRule.backButton().performClick()
            Log.i(TAG, "clickPreviousPageButton: Clicked the \"Back\" button")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun longClickPreviousPageButton(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(TAG, "longClickPreviousPageButton: Trying to long-click the \"Back\" button")
            composeTestRule.backButton().performTouchInput {
                longClick(durationMillis = LONG_CLICK_DURATION)
            }
            Log.i(TAG, "longClickPreviousPageButton: long-clicked the \"Back\" button")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun clickShareButton(interact: ShareOverlayRobot.() -> Unit): ShareOverlayRobot.Transition {
            Log.i(TAG, "clickShareButton: Trying to click the Share button from the new main menu design.")
            composeTestRule.shareButton().performClick()
            Log.i(TAG, "clickShareButton: Clicked the Share button from the new main menu design.")

            ShareOverlayRobot().interact()
            return ShareOverlayRobot.Transition()
        }

        fun closeMainMenuAndExitToBrowserView(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(TAG, "closeMainMenuAndExitToBrowserView: Trying to click device back button")
            mDevice.pressBack()
            Log.i(TAG, "closeMainMenuAndExitToBrowserView: Clicked the device back button")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun clickRefreshButton(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            for (i in 1..RETRY_COUNT) {
                Log.i(TAG, "clickRefreshButton: Started try #$i")
                try {
                    Log.i(
                        TAG,
                        "clickRefreshButton: Waiting for $waitingTimeLong until the \"Stop\" button does not exist",
                    )
                    composeTestRule.waitUntilDoesNotExist(
                        pageControl(getStringResource(R.string.browser_menu_stop)),
                        waitingTimeLong,
                    )
                    Log.i(
                        TAG,
                        "clickRefreshButton: Waited for $waitingTimeLong until the \"Stop\" button does not exist",
                    )
                    Log.i(TAG, "clickRefreshButton: Waiting for $waitingTime until the \"Refresh\" button exists")
                    composeTestRule.waitUntilAtLeastOneExists(
                        pageControl(getStringResource(R.string.browser_menu_refresh)),
                        waitingTime,
                    )
                    Log.i(TAG, "clickRefreshButton: Waited for $waitingTime until the \"Refresh\" button exists")
                } catch (e: ComposeTimeoutException) {
                    Log.i(TAG, "clickRefreshButton: ComposeTimeoutException caught, executing fallback methods")
                    if (i == RETRY_COUNT) {
                        throw e
                    } else {
                        closeMainMenuAndExitToBrowserView {}.openThreeDotMenu {}
                    }
                }
            }
            Log.i(TAG, "clickRefreshButton: Trying to click the \"Refresh\" button")
            composeTestRule.refreshButton().performClick()
            Log.i(TAG, "clickRefreshButton: Clicked the \"Refresh\" button")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun forceRefreshPage(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(TAG, "forceRefreshPage: Trying to long click the \"Refresh\" button")
            composeTestRule.refreshButton().performTouchInput {
                longClick(durationMillis = LONG_CLICK_DURATION)
            }
            Log.i(TAG, "forceRefreshPage: Long clicked the \"Refresh\" button")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun closeAllTabs(interact: HomeScreenRobot.() -> Unit): HomeScreenRobot.Transition {
            Log.i(TAG, "closeAllTabs: Trying to click the \"Close all tabs\" button")
            closeAllTabsButton().click()
            Log.i(TAG, "closeAllTabs: Clicked the \"Close all tabs\" button")

            HomeScreenRobot(composeTestRule).interact()
            return HomeScreenRobot.Transition(composeTestRule)
        }

        fun clickReportBrokenSiteButton(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(TAG, "openReportSiteIssue: Trying to click the \"Report Site Issue\" button")
            composeTestRule.reportBrokenSiteButton().performClick()
            Log.i(TAG, "openReportSiteIssue: Clicked the \"Report Site Issue\" button")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun clickFindInPageButton(interact: FindInPageRobot.() -> Unit): FindInPageRobot.Transition {
            Log.i(TAG, "clickFindInPageButton: Trying to click the FindInPage button from the new main menu design.")
            composeTestRule.findInPageButton().performClick()
            Log.i(TAG, "clickFindInPageButton: Clicked the FindInPage button from the new main menu design.")

            FindInPageRobot().interact()
            return FindInPageRobot.Transition()
        }

        fun clickCustomizeReaderViewButton(interact: ReaderViewRobot.() -> Unit): ReaderViewRobot.Transition {
            Log.i(TAG, "clickCustomizeReaderViewButton: Trying to click the \"Customize reader view\" button")
            composeTestRule
                .onNodeWithText(getStringResource(R.string.browser_menu_customize_reader_view_2))
                .performClick()
            Log.i(TAG, "clickCustomizeReaderViewButton: Clicked the \"Customize reader view\" button")

            ReaderViewRobot().interact()
            return ReaderViewRobot.Transition()
        }

        fun clickAddToShortcutsButton(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(
                TAG,
                "clickAddToShortcutsButton: Trying to click the \"Add to shortcuts\" button from the new main menu design.",
            )
            composeTestRule.addToShortcutsButton().performClick()
            Log.i(
                TAG,
                "clickAddToShortcutsButton: Clicked the \"Add to shortcuts\" button from the new main menu design.",
            )

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun clickRemoveFromShortcutsButton(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(
                TAG,
                "clickRemoveFromShortcutsButton: Trying to click the \"Remove from shortcuts\" button from the new main menu design.",
            )
            composeTestRule.removeFromShortcutsButton().performClick()
            Log.i(
                TAG,
                "clickRemoveFromShortcutsButton: Clicked the \"Remove from shortcuts\" button from the new main menu design.",
            )

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun clickAddToHomeScreenButton(interact: AddToHomeScreenRobot.() -> Unit): AddToHomeScreenRobot.Transition {
            Log.i(
                TAG,
                "clickAddToHomeScreenButton: Trying to click the \"Add to Home screen…\" button from the new main menu design.",
            )
            composeTestRule.addToHomeScreenButton().performClick()
            Log.i(
                TAG,
                "clickAddToHomeScreenButton: Clicked the \"Add to Home screen…\" button from the new main menu design.",
            )

            AddToHomeScreenRobot(composeTestRule).interact()
            return AddToHomeScreenRobot.Transition(composeTestRule)
        }

        fun clickAddAppToHomeScreenButton(interact: AddToHomeScreenRobot.() -> Unit): AddToHomeScreenRobot.Transition {
            Log.i(
                TAG,
                "clickAddToHomeScreenButton: Trying to click the \"Add app to Home screen…\" button from the new main menu design.",
            )
            composeTestRule.addAppToHomeScreenButton().performClick()
            Log.i(
                TAG,
                "clickAddToHomeScreenButton: Clicked the \"Add app to Home screen…\" button from the new main menu design.",
            )
            Log.i(
                TAG,
                "clickAddToHomeScreenButton: Waiting for $waitingTime until the \"Add app to Home screen…\" button does not exist.",
            )
            composeTestRule.waitUntilDoesNotExist(
                hasText(getStringResource(R.string.browser_menu_add_app_to_homescreen)),
                waitingTime,
            )
            Log.i(
                TAG,
                "clickAddToHomeScreenButton: Waited for $waitingTime until the \"Add app to Home screen…\" button does not exist.",
            )

            AddToHomeScreenRobot(composeTestRule).interact()
            return AddToHomeScreenRobot.Transition(composeTestRule)
        }

        fun clickExtensionsButton(
            interact: SettingsSubMenuAddonsManagerRobot.() -> Unit
        ): SettingsSubMenuAddonsManagerRobot.Transition {
            Log.i(TAG, "clickExtensionsButton: Trying to click the \"Extensions\" button")
            composeTestRule.extensionsButton().performClick()
            Log.i(TAG, "clickExtensionsButton: Clicked the \"Extensions\" button")
            composeTestRule.waitForIdle()
            waitForAppWindowToBeUpdated()

            SettingsSubMenuAddonsManagerRobot(composeTestRule).interact()
            return SettingsSubMenuAddonsManagerRobot.Transition(composeTestRule)
        }

        fun clickShareAllTabsButton(interact: ShareOverlayRobot.() -> Unit): ShareOverlayRobot.Transition {
            Log.i(TAG, "clickShareAllTabsButton: Trying to click the \"Share all tabs\" button")
            shareAllTabsButton().click()
            Log.i(TAG, "clickShareAllTabsButton: Clicked the \"Share all tabs\" button")

            ShareOverlayRobot().interact()
            return ShareOverlayRobot.Transition()
        }

        fun clickTranslateButton(interact: TranslationsRobot.() -> Unit): TranslationsRobot.Transition {
            Log.i(TAG, "clickTranslateButton: Trying to click the Translate button from the new main menu design.")
            composeTestRule.translatePageButton().performClick()
            Log.i(TAG, "clickTranslateButton: Clicked the Translate button from the new main menu design.")
            Log.i(TAG, "clickTranslateButton: Waiting for compose test rule to be idle")
            composeTestRule.waitForIdle()
            Log.i(TAG, "clickTranslateButton: Waited for compose test rule to be idle")

            TranslationsRobot(composeTestRule).interact()
            return TranslationsRobot.Transition(composeTestRule)
        }

        fun clickTranslatedButton(interact: TranslationsRobot.() -> Unit): TranslationsRobot.Transition {
            Log.i(TAG, "clickTranslateButton: Trying to click the Translate button from the new main menu design.")
            composeTestRule.waitUntilAtLeastOneExists(
                hasText(getStringResource(R.string.browser_menu_translated)),
                waitingTime,
            )
            composeTestRule.translatedButton().assertIsDisplayed()
            composeTestRule.translatedButton().performClick()
            Log.i(TAG, "clickTranslateButton: Clicked the Translate button from the new main menu design.")
            TranslationsRobot(composeTestRule).interact()
            return TranslationsRobot.Transition(composeTestRule)
        }

        fun clickOutsideTheMainMenu(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(TAG, "clickOutsideTheMainMenu: Trying to click outside the main menu.")
            itemWithResId("$packageName:id/touch_outside").clickTopLeft()
            Log.i(TAG, "clickOutsideTheMainMenu: Clicked click outside the main menu.")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun clickSaveAsPDFButton(interact: DownloadRobot.() -> Unit): DownloadRobot.Transition {
            Log.i(
                TAG,
                "clickSaveAsPDFButton: Trying to click the \"Save as PDF…\" button from the new main menu design.",
            )
            composeTestRule.saveAsPDFButton().performClick()
            Log.i(TAG, "clickSaveAsPDFButton: Clicked the \"Save as PDF…\" button from the new main menu design.")

            DownloadRobot(composeTestRule).interact()
            return DownloadRobot.Transition(composeTestRule)
        }

        fun clickExtensionsChevronFromMainMenu(
            interact: SettingsSubMenuAddonsManagerRobot.() -> Unit
        ): SettingsSubMenuAddonsManagerRobot.Transition {
            Log.i(
                TAG,
                "clickExtensionsChevronFromMainMenu: Trying to click the \"Extensions chevron\" button from the new main menu design.",
            )
            composeTestRule.waitUntilAtLeastOneExists(extensionsItem(), waitingTimeLong)
            composeTestRule.extensionsButton().performClick()
            Log.i(
                TAG,
                "clickExtensionsChevronFromMainMenu: Clicked the \"Extensions chevron\" button from the new main menu design.",
            )

            SettingsSubMenuAddonsManagerRobot(composeTestRule).interact()
            return SettingsSubMenuAddonsManagerRobot.Transition(composeTestRule)
        }

        fun clickSummarizePageButton(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(
                TAG,
                "clickSummarizePageButton: Trying to click the Summarize Page button from the new main menu design.",
            )
            composeTestRule.summarizePageButton().performClick()
            Log.i(TAG, "clickSummarizePageButton: Clicked the Summarize Page button from the new main menu design.")
            Log.i(TAG, "clickSummarizePageButton: Waiting for compose test rule to be idle")
            composeTestRule.waitForIdle()
            Log.i(TAG, "clickSummarizePageButton: Waited for compose test rule to be idle")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun dismissMainMenu(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(TAG, "dismissMainMenu: Trying to dismiss the main menu from the new main menu design.")
            mDevice.pressBack()
            Log.i(TAG, "dismissMainMenu: Dismissed the main menu from the new main menu design.")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }
    }
}

fun mainMenuScreen(
    composeTestRule: ComposeTestRule,
    interact: ThreeDotMenuMainRobot.() -> Unit,
): ThreeDotMenuMainRobot.Transition {
    ThreeDotMenuMainRobot(composeTestRule).interact()
    return ThreeDotMenuMainRobot.Transition(composeTestRule)
}

private fun editBookmarkButton() = onView(withText("Edit"))

private fun closeAllTabsButton() = onView(allOf(withText("Close all tabs"))).inRoot(RootMatchers.isPlatformPopup())

private fun shareTabButton() = onView(allOf(withText("Share all tabs"))).inRoot(RootMatchers.isPlatformPopup())

private fun selectTabsButton() = onView(allOf(withText("Select tabs"))).inRoot(RootMatchers.isPlatformPopup())

private fun removeFromShortcutsButton() = onView(allOf(withText(R.string.browser_menu_remove_from_shortcuts)))

private fun addAppToHomeScreenButton() =
    itemContainingText(getStringResource(R.string.browser_menu_add_app_to_homescreen))

private fun shareAllTabsButton() = onView(allOf(withText("Share all tabs"))).inRoot(RootMatchers.isPlatformPopup())

// ComposeMainMenu

/** An item of the main menu with this text. */
private fun mainMenuItem(text: String) = hasText(text).and(hasAnyAncestor(hasTestTag(MenuTestTag.MAIN_MENU)))

private fun ComposeTestRule.mainMenuItemButton(text: String) = onNode(mainMenuItem(text))

/** A page control of the main menu, excluding toolbar buttons with the same content description. */
private fun pageControl(description: String) =
    hasContentDescription(description).and(hasAnyAncestor(hasTestTag(MenuTestTag.MAIN_MENU)))

private fun ComposeTestRule.pageControlButton(description: String) = onNode(pageControl(description))

private fun ComposeTestRule.backButton() = pageControlButton(getStringResource(R.string.browser_menu_back))

private fun ComposeTestRule.forwardButton() = pageControlButton(getStringResource(R.string.browser_menu_forward))

private fun ComposeTestRule.refreshButton() = pageControlButton(getStringResource(R.string.browser_menu_refresh))

private fun ComposeTestRule.shareButton() = pageControlButton(getStringResource(R.string.browser_menu_share))

/** The menu items are in a lazy list, which only has nodes for the items scrolled into view. */
private fun ComposeTestRule.scrollMainMenuTo(text: String) =
    onNode(hasScrollToNodeAction().and(hasAnyAncestor(hasTestTag(MenuTestTag.MAIN_MENU))))
        .performScrollToNode(hasText(text))

private fun ComposeTestRule.signInButton() = onNodeWithText(getStringResource(R.string.browser_menu_sign_in))

private fun ComposeTestRule.settingsButton(localizedText: String = getStringResource(R.string.browser_menu_settings)) =
    onNodeWithText(localizedText)

private fun extensionsItem() = hasText(getStringResource(R.string.browser_menu_extensions))

private fun ComposeTestRule.extensionsButton() = onNode(extensionsItem())

private fun ComposeTestRule.noExtensionsEnabledButton() =
    onNode(extensionsItem().and(hasText(getStringResource(R.string.browser_menu_no_extensions_installed_description))))

private fun ComposeTestRule.moreButton() = onNodeWithText(getStringResource(R.string.browser_menu_more_settings))

private fun ComposeTestRule.bookmarksButton() = onNodeWithText(getStringResource(R.string.library_bookmarks))

private fun ComposeTestRule.historyButton() = onNodeWithText(getStringResource(R.string.library_history))

private fun ComposeTestRule.downloadsButton() = onNodeWithText(getStringResource(R.string.library_downloads))

private fun ComposeTestRule.passwordsButton() = onNodeWithText(getStringResource(R.string.browser_menu_passwords))

private fun ComposeTestRule.quitFirefoxButton() =
    onNodeWithText(getStringResource(R.string.browser_menu_delete_browsing_data_on_quit, appName))

// Page main menu items

private fun ComposeTestRule.findInPageButton() = onNodeWithText(getStringResource(R.string.browser_menu_find_in_page))

private fun ComposeTestRule.toolsMenuButton() = onNodeWithTag("mainMenu.tools")

private fun ComposeTestRule.saveMenuButton() = onNodeWithTag("mainMenu.save")

private fun ComposeTestRule.bookmarkPageButton() =
    mainMenuItemButton(getStringResource(R.string.browser_menu_bookmark_this_page_2))

private fun ComposeTestRule.desktopSiteButton() = onNodeWithText(getStringResource(R.string.browser_menu_desktop_site))

private fun ComposeTestRule.enabledDesktopSiteButton() =
    onNode(
        hasText(getStringResource(R.string.browser_menu_desktop_site))
            .and(
                SemanticsMatcher.expectValue(
                    SemanticsProperties.StateDescription,
                    getStringResource(R.string.browser_feature_desktop_site_on),
                )
            )
    )

private fun ComposeTestRule.disabledDesktopSiteButton() =
    onNode(
        hasText(getStringResource(R.string.browser_menu_desktop_site))
            .and(
                SemanticsMatcher.expectValue(
                    SemanticsProperties.StateDescription,
                    getStringResource(R.string.browser_feature_desktop_site_off),
                )
            )
    )

// Save sub menu items

private fun ComposeTestRule.editBookmarkButton() =
    mainMenuItemButton(getStringResource(R.string.browser_menu_edit_bookmark))

private fun ComposeTestRule.addToShortcutsButton() =
    onNodeWithText(getStringResource(R.string.browser_menu_add_to_shortcuts))

private fun ComposeTestRule.removeFromShortcutsButton() =
    onNodeWithText(getStringResource(R.string.browser_menu_remove_from_shortcuts))

private fun ComposeTestRule.addToHomeScreenButton() =
    onNodeWithText(getStringResource(R.string.browser_menu_add_to_homescreen))

private fun ComposeTestRule.addAppToHomeScreenButton() =
    onNodeWithText(getStringResource(R.string.browser_menu_add_app_to_homescreen))

private fun ComposeTestRule.saveAsPDFButton() = onNodeWithText(getStringResource(R.string.browser_menu_save_as_pdf_2))

private fun ComposeTestRule.translatePageButton() =
    onNodeWithText(getStringResource(R.string.browser_menu_translate_page_2))

private fun ComposeTestRule.translatedButton() = onNodeWithText(getStringResource(R.string.browser_menu_translated))

private fun ComposeTestRule.reportBrokenSiteButton() =
    onNodeWithText(getStringResource(R.string.browser_menu_webcompat_reporter_2))

private fun ComposeTestRule.printContentButton() = onNodeWithText(getStringResource(R.string.browser_menu_print_2))

private fun ComposeTestRule.defaultOpenInAppButton() =
    onNodeWithText(getStringResource(R.string.browser_menu_open_app_link))

private fun ComposeTestRule.openInAppNameButton(appName: String) =
    onNodeWithText(getStringResource(R.string.browser_menu_open_in_fenix, appName))

private fun ComposeTestRule.summarizePageButton() =
    onNodeWithText(getStringResource(R.string.browser_menu_summarize_page))

private fun ComposeTestRule.customizeHomepageButton() =
    onNodeWithText(getStringResource(R.string.browser_menu_customize_homepage))
