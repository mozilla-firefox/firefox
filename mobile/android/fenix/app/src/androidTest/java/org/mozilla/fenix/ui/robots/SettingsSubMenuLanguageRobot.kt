/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.robots

import android.util.Log
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextReplacement
import mozilla.components.compose.base.R as composeBaseR
import org.mozilla.fenix.R
import org.mozilla.fenix.helpers.Constants.TAG
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTime
import org.mozilla.fenix.helpers.TestHelper.mDevice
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
        waitForText(languageName)
        Log.i(TAG, "selectLanguageSearchResult: Trying to click language: $languageName")
        composeTestRule.onNodeWithText(languageName).performClick()
        Log.i(TAG, "selectLanguageSearchResult: Clicked language: $languageName")
    }

    fun verifyLanguageHeaderIsTranslated(translation: String) = waitForText(translation)

    fun verifySelectedLanguage(language: String) {
        waitForLanguageList()
        Log.i(TAG, "verifySelectedLanguage: Trying to verify that language: $language is selected")
        languagesList().performScrollToNode(hasText(language))
        composeTestRule.onNodeWithText(language).assertIsSelected()
        Log.i(TAG, "verifySelectedLanguage: Verified that language: $language is selected")
    }

    fun openSearchBar() {
        Log.i(TAG, "openSearchBar: Trying to click the search bar")
        composeTestRule.onNodeWithContentDescription(getStringResource(R.string.locale_search_hint)).performClick()
        Log.i(TAG, "openSearchBar: Clicked the search bar")
    }

    fun typeInSearchBar(text: String) {
        Log.i(TAG, "typeInSearchBar: Trying to set search bar text to: $text")
        composeTestRule.onNode(hasSetTextAction()).performTextReplacement(text)
        Log.i(TAG, "typeInSearchBar: Search bar text was set to: $text")
    }

    fun verifySearchResultsContains(languageName: String) {
        waitForText(languageName)
        composeTestRule.onNodeWithText(languageName).assertIsDisplayed()
    }

    fun clearSearchBar() {
        Log.i(TAG, "clearSearchBar: Trying to click the clear search bar button")
        composeTestRule
            .onNodeWithContentDescription(
                getStringResource(composeBaseR.string.text_field_cross_trailing_icon_default_content_description)
            )
            .performClick()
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

    private fun waitForText(text: String) {
        Log.i(TAG, "waitForText: Waiting for $waitingTime ms for text: $text to exist")
        composeTestRule.waitUntil(waitingTime) {
            composeTestRule.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty()
        }
        Log.i(TAG, "waitForText: Waited for $waitingTime ms for text: $text to exist")
    }

    class Transition(private val composeTestRule: ComposeTestRule) {

        fun goBack(interact: SettingsRobot.() -> Unit): SettingsRobot.Transition {
            Log.i(TAG, "goBack: Waiting for device to be idle")
            mDevice.waitForIdle()
            Log.i(TAG, "goBack: Waited for device to be idle")
            Log.i(TAG, "goBack: Trying to click the navigate up button")
            composeTestRule
                .onNodeWithContentDescription(
                    getStringResource(
                        composeBaseR.string.mozac_compose_base_top_app_bar_navigate_up_content_description
                    )
                )
                .performClick()
            Log.i(TAG, "goBack: Clicked the navigate up button")

            SettingsRobot().interact()
            return SettingsRobot.Transition()
        }
    }
}
