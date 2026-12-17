/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.autocomplete

import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class AutocompleteSettingsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val topSitesChanges = mutableListOf<Boolean>()
    private val customSitesChanges = mutableListOf<Boolean>()
    private var manageSitesClicks = 0
    private var learnMoreClicks = 0

    private val allOn = AutocompleteSettingsUiState(topSitesEnabled = true, customSitesEnabled = true)
    private val allOff = AutocompleteSettingsUiState(topSitesEnabled = false, customSitesEnabled = false)

    private fun setContent(state: AutocompleteSettingsUiState) {
        composeTestRule.setContent {
            FocusTheme {
                AutocompleteSettingsScreen(
                    state = state,
                    onTopSitesChange = { topSitesChanges.add(it) },
                    onCustomSitesChange = { customSitesChanges.add(it) },
                    onManageSitesClick = { manageSitesClicks++ },
                    onLearnMoreClick = { learnMoreClicks++ },
                )
            }
        }
    }

    @Test
    fun `WHEN the screen is shown THEN all titles and the summaries with the app name are displayed`() {
        setContent(allOn)

        val appName = testContext.getString(R.string.app_name)
        listOf(
                testContext.getString(R.string.preference_switch_autocomplete_topsites),
                testContext.getString(R.string.preference_autocomplete_topsite_summary2, appName),
                testContext.getString(R.string.preference_switch_autocomplete_user_list),
                testContext.getString(R.string.preference_autocomplete_user_list_summary2, appName),
                testContext.getString(R.string.preference_autocomplete_subitem_manage_sites),
            )
            .forEach { composeTestRule.onNodeWithText(it).assertIsDisplayed() }
        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.TOP_SITES_LEARN_MORE).assertIsDisplayed()
        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.CUSTOM_SITES_LEARN_MORE).assertIsDisplayed()
    }

    @Test
    fun `GIVEN both options are enabled THEN both switches are on`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.TOP_SITES).assertIsOn()
        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.CUSTOM_SITES).assertIsOn()
    }

    @Test
    fun `GIVEN both options are disabled THEN both switches are off`() {
        setContent(allOff)

        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.TOP_SITES).assertIsOff()
        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.CUSTOM_SITES).assertIsOff()
    }

    @Test
    fun `GIVEN only top sites is enabled THEN only its switch is on`() {
        setContent(allOff.copy(topSitesEnabled = true))

        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.TOP_SITES).assertIsOn()
        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.CUSTOM_SITES).assertIsOff()
    }

    @Test
    fun `WHEN switches that are off are clicked THEN their callbacks are invoked with true`() {
        setContent(allOff)

        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.TOP_SITES).performClick()
        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.CUSTOM_SITES).performClick()

        assertEquals(listOf(true), topSitesChanges)
        assertEquals(listOf(true), customSitesChanges)
    }

    @Test
    fun `WHEN switches that are on are clicked THEN their callbacks are invoked with false`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.TOP_SITES).performClick()
        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.CUSTOM_SITES).performClick()

        assertEquals(listOf(false), topSitesChanges)
        assertEquals(listOf(false), customSitesChanges)
    }

    @Test
    fun `GIVEN custom sites is enabled WHEN manage sites is clicked THEN its callback is invoked`() {
        setContent(allOn)

        composeTestRule
            .onNodeWithTag(AutocompleteSettingsTestTags.MANAGE_SITES)
            .assertIsEnabled()
            .assertHasClickAction()
            .performClick()

        assertEquals(1, manageSitesClicks)
    }

    @Test
    fun `GIVEN custom sites is disabled WHEN manage sites is clicked THEN its callback is not invoked`() {
        setContent(allOn.copy(customSitesEnabled = false))

        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.MANAGE_SITES).assertIsNotEnabled().performClick()

        assertEquals(0, manageSitesClicks)
    }

    @Test
    fun `WHEN the learn more links are clicked THEN onLearnMoreClick is invoked and no switch is toggled`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.TOP_SITES_LEARN_MORE).performClick()
        composeTestRule.onNodeWithTag(AutocompleteSettingsTestTags.CUSTOM_SITES_LEARN_MORE).performClick()

        assertEquals(2, learnMoreClicks)
        assertEquals(emptyList<Boolean>(), topSitesChanges)
        assertEquals(emptyList<Boolean>(), customSitesChanges)
    }
}
