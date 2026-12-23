/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.activity.robots

import androidx.test.espresso.Espresso
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.action.ViewActions.click
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.ViewMatchers.isDisplayed
import androidx.test.espresso.matcher.ViewMatchers.withId
import androidx.test.espresso.matcher.ViewMatchers.withText
import androidx.test.uiautomator.UiObject
import androidx.test.uiautomator.UiScrollable
import androidx.test.uiautomator.UiSelector
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.mozilla.focus.R
import org.mozilla.focus.autocomplete.AutocompleteAddTestTags
import org.mozilla.focus.autocomplete.AutocompleteSettingsTestTags
import org.mozilla.focus.helpers.TestHelper.getStringResource
import org.mozilla.focus.helpers.TestHelper.getTargetContext
import org.mozilla.focus.helpers.TestHelper.mDevice
import org.mozilla.focus.helpers.TestHelper.waitingTime
import org.mozilla.focus.settings.InstalledSearchEnginesTestTags
import org.mozilla.focus.settings.SearchSettingsTestTags

class SearchSettingsRobot {

    fun verifySearchSettingsItems() {
        assertTrue("Default search engine not shown", searchEngineDefaultOption().waitForExists(waitingTime))
        searchSuggestionDescription()
        verifySearchSuggestionsSwitchState()
        assertTrue(
            "Search suggestions Learn more link not shown",
            searchSuggestionLearnMoreLink().waitForExists(waitingTime),
        )
        assertTrue("URL autocomplete state not shown", urlAutocompleteDefaultOption().waitForExists(waitingTime))
    }

    fun openSearchEngineSubMenu() {
        searchEngineSubMenu().click()
    }

    fun selectSearchEngine(engineName: String) {
        val list = searchEngineList()
        assertTrue("Search engine list not found", list.waitForExists(waitingTime))
        list.getChildByText(UiSelector().resourceId(InstalledSearchEnginesTestTags.ENGINE_ROW), engineName).click()
    }

    fun clickSearchSuggestionsSwitch() {
        searchSuggestionsSwitch().click()
    }

    fun verifySearchSuggestionsSwitchState(enabled: Boolean = false) {
        if (enabled) {
            assertTrue(searchSuggestionsSwitch().isChecked)
        } else {
            assertFalse(searchSuggestionsSwitch().isChecked)
        }
    }

    fun openUrlAutocompleteSubMenu() {
        urlAutocompleteSubMenu().click()
    }

    fun openManageSitesSubMenu() {
        manageSitesSubMenu().click()
    }

    fun openAddCustomUrlDialog() {
        addCustomUrlButton.check(matches(isDisplayed()))
        addCustomUrlButton.perform(click())
    }

    fun enterCustomUrl(url: String) {
        assertTrue("Custom URL field not shown", customUrlField().waitForExists(waitingTime))
        customUrlField().setText(url)
    }

    fun saveCustomUrl() {
        assertTrue("Save button not shown", saveButton().waitForExists(waitingTime))
        saveButton().click()
    }

    fun verifySavedCustomURL(url: String) {
        savedCustomUrlText.check(matches(withText(url)))
    }

    fun removeCustomUrl() {
        Espresso.openActionBarOverflowOrOptionsMenu(getTargetContext)
        onView(withText(R.string.preference_autocomplete_menu_remove)).perform(click())
        savedCustomUrlText.perform(click())
        onView(withId(R.id.remove)).perform(click())
    }

    fun verifyCustomUrlDialogNotClosed() {
        assertTrue("Add custom URL screen was closed", saveButton().waitForExists(waitingTime))
    }

    fun toggleCustomAutocomplete() {
        customAutocompleteSwitch().click()
    }

    fun toggleTopSitesAutocomplete() {
        topSitesAutocompleteSwitch().click()
    }

    class Transition
}

private fun searchEngineSubMenu() =
    composeRow(SearchSettingsTestTags.SEARCH_ENGINE, getStringResource(R.string.preference_search_engine_label))

private fun searchEngineDefaultOption() = searchEngineSubMenu().getChild(UiSelector().textContains("Google"))

private fun searchEngineList() = UiScrollable(UiSelector().resourceId(InstalledSearchEnginesTestTags.LIST))

private fun searchSuggestionsHeading() =
    composeRow(
        SearchSettingsTestTags.SEARCH_SUGGESTIONS,
        getStringResource(R.string.preference_show_search_suggestions),
    )

private fun searchSuggestionDescription() =
    composeRow(
        SearchSettingsTestTags.SEARCH_SUGGESTIONS,
        getStringResource(R.string.preference_show_search_suggestions_summary),
    )

private fun searchSuggestionLearnMoreLink(): UiObject =
    mDevice.findObject(UiSelector().resourceId(SearchSettingsTestTags.SEARCH_SUGGESTIONS_LEARN_MORE))

private fun searchSuggestionsSwitch() = searchSuggestionsHeading()

private fun urlAutocompleteSubMenu() =
    composeRow(SearchSettingsTestTags.URL_AUTOCOMPLETE, getStringResource(R.string.preference_subitem_autocomplete))

private fun urlAutocompleteDefaultOption() =
    urlAutocompleteSubMenu().getChild(UiSelector().textContains(getStringResource(R.string.preference_state_on)))

private fun topSitesAutocompleteSwitch() =
    composeRow(
        AutocompleteSettingsTestTags.TOP_SITES,
        getStringResource(R.string.preference_switch_autocomplete_topsites),
    )

private fun customAutocompleteSwitch() =
    composeRow(
        AutocompleteSettingsTestTags.CUSTOM_SITES,
        getStringResource(R.string.preference_switch_autocomplete_user_list),
    )

private fun manageSitesSubMenu() =
    composeRow(
        AutocompleteSettingsTestTags.MANAGE_SITES,
        getStringResource(R.string.preference_autocomplete_subitem_manage_sites),
    )

/** Finds a Compose settings row by its test tag and checks that it shows [text]. */
private fun composeRow(testTag: String, text: String): UiObject {
    val row = mDevice.findObject(UiSelector().resourceId(testTag))
    assertTrue("Row '$testTag' not found", row.waitForExists(waitingTime))
    assertTrue(
        "Row '$testTag' does not show '$text'",
        row.getChild(UiSelector().textContains(text)).waitForExists(waitingTime),
    )
    return row
}

private val addCustomUrlButton = onView(withText(R.string.preference_autocomplete_action_add))

private val savedCustomUrlText = onView(withId(R.id.domainView))

private fun customUrlField() = mDevice.findObject(UiSelector().resourceId(AutocompleteAddTestTags.DOMAIN))

private fun saveButton() = mDevice.findObject(UiSelector().resourceId(AutocompleteAddTestTags.SAVE))
