/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.robots

import android.util.Log
import androidx.appcompat.R as appcompatR
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.action.ViewActions
import androidx.test.espresso.matcher.ViewMatchers
import androidx.test.espresso.matcher.ViewMatchers.withId
import androidx.test.uiautomator.UiSelector
import org.hamcrest.CoreMatchers
import org.mozilla.fenix.R
import org.mozilla.fenix.helpers.Constants.TAG
import org.mozilla.fenix.helpers.MatcherHelper.assertUIObjectExists
import org.mozilla.fenix.helpers.MatcherHelper.itemWithText
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTime
import org.mozilla.fenix.helpers.TestHelper.mDevice
import org.mozilla.fenix.helpers.TestHelper.packageName
import org.mozilla.fenix.helpers.click
import org.mozilla.fenix.settings.advanced.LOCALE_LIST_TEST_TAG

class SettingsSubMenuLanguageRobot(private val composeTestRule: ComposeTestRule) {
    fun selectLanguage(language: String) {
        waitForLanguageList()
        Log.i(TAG, "selectLanguage: Trying to click language: $language")
        languagesList().performScrollToNode(hasText(language))
        composeTestRule.onNodeWithText(language).performClick()
        Log.i(TAG, "selectLanguage: Clicked language: $language")
    }

    fun selectLanguageSearchResult(languageName: String) {
        waitForLanguage(languageName)
        Log.i(TAG, "selectLanguageSearchResult: Trying to click language: $languageName")
        composeTestRule.onNodeWithText(languageName).performClick()
        Log.i(TAG, "selectLanguageSearchResult: Clicked language: $languageName")
    }

    fun verifyLanguageHeaderIsTranslated(translation: String) = assertUIObjectExists(itemWithText(translation))

    fun verifySelectedLanguage(language: String) {
        waitForLanguageList()
        Log.i(TAG, "verifySelectedLanguage: Trying to verify that language: $language is selected")
        languagesList().performScrollToNode(hasText(language))
        composeTestRule.onNodeWithText(language).assertIsSelected()
        Log.i(TAG, "verifySelectedLanguage: Verified that language: $language is selected")
    }

    fun openSearchBar() {
        Log.i(TAG, "openSearchBar: Trying to click the search bar")
        onView(withId(R.id.search)).click()
        Log.i(TAG, "openSearchBar: Clicked the search bar")
    }

    fun typeInSearchBar(text: String) {
        Log.i(TAG, "typeInSearchBar: Waiting for $waitingTime ms for search bar to exist")
        searchBar().waitForExists(waitingTime)
        Log.i(TAG, "typeInSearchBar: Waited for $waitingTime ms for search bar to exist")
        Log.i(TAG, "typeInSearchBar: Trying to set search bar text to: $text")
        searchBar().setText(text)
        Log.i(TAG, "typeInSearchBar: Search bar text was set to: $text")
    }

    fun verifySearchResultsContains(languageName: String) {
        waitForLanguage(languageName)
        composeTestRule.onNodeWithText(languageName).assertIsDisplayed()
    }

    fun clearSearchBar() {
        Log.i(TAG, "clearSearchBar: Trying to click the clear search bar button")
        onView(withId(appcompatR.id.search_close_btn)).click()
        Log.i(TAG, "clearSearchBar: Clicked the clear search bar button")
    }

    fun verifyLanguageListIsDisplayed() {
        waitForLanguageList()
        languagesList().assertIsDisplayed()
    }

    private fun languagesList() = composeTestRule.onNodeWithTag(LOCALE_LIST_TEST_TAG)

    private fun waitForLanguageList() {
        Log.i(TAG, "waitForLanguageList: Waiting for $waitingTime ms for language list to exist")
        composeTestRule.waitUntil(waitingTime) {
            composeTestRule.onAllNodesWithTag(LOCALE_LIST_TEST_TAG).fetchSemanticsNodes().isNotEmpty()
        }
        Log.i(TAG, "waitForLanguageList: Waited for $waitingTime ms for language list to exist")
    }

    private fun waitForLanguage(language: String) {
        Log.i(TAG, "waitForLanguage: Waiting for $waitingTime ms for language: $language to exist")
        composeTestRule.waitUntil(waitingTime) {
            composeTestRule.onAllNodesWithText(language).fetchSemanticsNodes().isNotEmpty()
        }
        Log.i(TAG, "waitForLanguage: Waited for $waitingTime ms for language: $language to exist")
    }

    class Transition {

        fun goBack(interact: SettingsRobot.() -> Unit): SettingsRobot.Transition {
            Log.i(TAG, "goBack: Waiting for device to be idle")
            mDevice.waitForIdle()
            Log.i(TAG, "goBack: Waited for device to be idle")
            Log.i(TAG, "goBack: Trying to click the navigate up button")
            goBackButton().perform(ViewActions.click())
            Log.i(TAG, "goBack: Clicked the navigate up button")

            SettingsRobot().interact()
            return SettingsRobot.Transition()
        }
    }
}

private fun goBackButton() = onView(CoreMatchers.allOf(ViewMatchers.withContentDescription("Navigate up")))

private fun searchBar() = mDevice.findObject(UiSelector().resourceId("$packageName:id/search_src_text"))
