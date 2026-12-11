/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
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
class GeneralSettingsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val selectedThemes = mutableListOf<ThemeOption>()
    private var languageClicks = 0
    private var defaultBrowserClicks = 0

    private fun setContent(
        selectedTheme: ThemeOption = ThemeOption.FollowDevice,
        followDeviceTitleRes: Int = R.string.preference_follow_device_theme,
        localeSummary: String = "System default",
        isDefaultBrowser: Boolean = false,
    ) {
        composeTestRule.setContent {
            FocusTheme {
                GeneralSettingsScreen(
                    state =
                        GeneralSettingsUiState(
                            selectedTheme = selectedTheme,
                            followDeviceTitleRes = followDeviceTitleRes,
                            localeSummary = localeSummary,
                            isDefaultBrowser = isDefaultBrowser,
                        ),
                    onThemeSelected = { selectedThemes.add(it) },
                    onLanguageClick = { languageClicks++ },
                    onDefaultBrowserClick = { defaultBrowserClicks++ },
                )
            }
        }
    }

    @Test
    fun `GIVEN follow device theme is selected THEN only its option is selected`() {
        setContent(selectedTheme = ThemeOption.FollowDevice)

        composeTestRule.onNodeWithText("Theme").assertIsDisplayed()
        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.THEME_FOLLOW_DEVICE).assertIsSelected()
        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.THEME_LIGHT).assertIsNotSelected()
        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.THEME_DARK).assertIsNotSelected()
    }

    @Test
    fun `GIVEN dark theme is selected THEN only its option is selected`() {
        setContent(selectedTheme = ThemeOption.Dark)

        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.THEME_DARK).assertIsSelected()
        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.THEME_LIGHT).assertIsNotSelected()
        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.THEME_FOLLOW_DEVICE).assertIsNotSelected()
    }

    @Test
    fun `WHEN a theme option is clicked THEN onThemeSelected is invoked with that option`() {
        setContent()

        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.THEME_DARK).performClick()
        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.THEME_LIGHT).performClick()
        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.THEME_FOLLOW_DEVICE).performClick()

        assertEquals(listOf(ThemeOption.Dark, ThemeOption.Light, ThemeOption.FollowDevice), selectedThemes)
    }

    @Test
    fun `GIVEN a follow device title resource THEN the follow device option shows it`() {
        setContent(followDeviceTitleRes = R.string.preference_auto_battery_theme)

        composeTestRule.onNodeWithText("Set by Battery Saver").assertIsDisplayed()
        composeTestRule.onNodeWithText("Follow device theme").assertDoesNotExist()
    }

    @Test
    fun `GIVEN the follow device theme title THEN the theme option labels are shown`() {
        setContent()

        composeTestRule.onNodeWithText("Light").assertIsDisplayed()
        composeTestRule.onNodeWithText("Dark").assertIsDisplayed()
        composeTestRule.onNodeWithText("Follow device theme").assertIsDisplayed()
    }

    @Test
    fun `WHEN the language row is clicked THEN it shows the locale summary and invokes onLanguageClick`() {
        setContent(localeSummary = "Deutsch")

        composeTestRule.onNodeWithText("Language").assertIsDisplayed()
        composeTestRule.onNodeWithText("Deutsch").assertIsDisplayed()

        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.LANGUAGE).performClick()

        assertEquals(1, languageClicks)
    }

    @Test
    fun `GIVEN the app is not the default browser THEN the default browser switch is off`() {
        setContent(isDefaultBrowser = false)

        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.DEFAULT_BROWSER).assertIsOff()
    }

    @Test
    fun `GIVEN the app is the default browser THEN the default browser switch is on`() {
        setContent(isDefaultBrowser = true)

        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.DEFAULT_BROWSER).assertIsOn()
    }

    @Test
    fun `WHEN the default browser row is clicked THEN onDefaultBrowserClick is invoked and the switch is unchanged`() {
        setContent(isDefaultBrowser = false)

        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.DEFAULT_BROWSER).performClick()

        assertEquals(1, defaultBrowserClicks)
        composeTestRule.onNodeWithTag(GeneralSettingsTestTags.DEFAULT_BROWSER).assertIsOff()
    }
}
