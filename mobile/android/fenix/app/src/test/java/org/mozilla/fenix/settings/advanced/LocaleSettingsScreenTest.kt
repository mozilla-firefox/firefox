/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.advanced

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.Locale
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R

@RunWith(AndroidJUnit4::class)
class LocaleSettingsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val systemLocale = Locale.US
    private val interactor = FakeLocaleSettingsViewInteractor()
    private val followDeviceLanguage = testContext.getString(R.string.default_locale_text)

    @Test
    fun `GIVEN the app follows the device language WHEN the screen is displayed THEN only the follow device language item is selected`() {
        setContent(selectedLocale = systemLocale, isSystemDefaultSelected = true)

        composeTestRule.onAllNodes(isSelected()).assertCountEquals(1)
        composeTestRule.onNodeWithText(followDeviceLanguage).assertIsSelected()
    }

    @Test
    fun `GIVEN the system locale is explicitly selected WHEN the screen is displayed THEN only its own item is selected`() {
        setContent(selectedLocale = systemLocale, isSystemDefaultSelected = false)

        composeTestRule.onAllNodes(isSelected()).assertCountEquals(1)
        composeTestRule.onNode(hasText("English (United States)") and !hasText(followDeviceLanguage)).assertIsSelected()
    }

    @Test
    fun `WHEN the screen is displayed THEN each item is a radio button that exposes its position in the list`() {
        setContent(selectedLocale = systemLocale, isSystemDefaultSelected = true)

        listOf(followDeviceLanguage, "Français").zip(listOf(0, 2)).forEach { (text, position) ->
            val semantics = composeTestRule.onNodeWithText(text).fetchSemanticsNode().config

            assertEquals(Role.RadioButton, semantics.getOrNull(SemanticsProperties.Role))
            assertEquals(position, semantics.getOrNull(SemanticsProperties.CollectionItemInfo)?.rowIndex)
        }
    }

    @Test
    fun `WHEN a locale is clicked THEN that locale is selected`() {
        setContent(selectedLocale = systemLocale, isSystemDefaultSelected = true)

        composeTestRule.onNodeWithText("Français").performClick()

        assertEquals(listOf(Locale.FRENCH), interactor.selectedLocales)
        assertEquals(0, interactor.defaultLocaleSelectedCount)
    }

    @Test
    fun `WHEN the follow device language item is clicked THEN the default locale is selected`() {
        setContent(selectedLocale = Locale.FRENCH, isSystemDefaultSelected = false)

        composeTestRule.onNodeWithText(followDeviceLanguage).performClick()

        assertEquals(1, interactor.defaultLocaleSelectedCount)
        assertEquals(emptyList<Locale>(), interactor.selectedLocales)
    }

    private fun setContent(selectedLocale: Locale, isSystemDefaultSelected: Boolean) {
        val locales = listOf(systemLocale, systemLocale, Locale.FRENCH)

        composeTestRule.setContent {
            LocaleSettingsScreen(
                state =
                    LocaleSettingsState(
                        localeList = locales,
                        searchedLocaleList = locales,
                        selectedLocale = selectedLocale,
                    ),
                isSystemDefaultSelected = isSystemDefaultSelected,
                interactor = interactor,
            )
        }
    }

    private class FakeLocaleSettingsViewInteractor : LocaleSettingsViewInteractor {
        val selectedLocales = mutableListOf<Locale>()
        var defaultLocaleSelectedCount = 0

        override fun onLocaleSelected(locale: Locale) {
            selectedLocales.add(locale)
        }

        override fun onDefaultLocaleSelected() {
            defaultLocaleSelectedCount++
        }

        override fun onSearchQueryTyped(query: String) = Unit
    }
}
