/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import android.content.res.Configuration
import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.tooling.preview.Preview
import org.mozilla.focus.R
import org.mozilla.focus.ui.preferences.PreferenceCategory
import org.mozilla.focus.ui.preferences.RadioButtonPreference
import org.mozilla.focus.ui.preferences.SwitchPreference
import org.mozilla.focus.ui.preferences.TextPreference
import org.mozilla.focus.ui.theme.FocusTheme

/** The app theme options offered in the general settings. */
enum class ThemeOption {
    Light,
    Dark,
    FollowDevice,
}

/**
 * State of the general settings screen.
 *
 * @property selectedTheme The currently selected theme option.
 * @property followDeviceTitleRes Title of the [ThemeOption.FollowDevice] option, which depends on the Android version.
 * @property localeSummary Name of the currently selected app language.
 * @property isDefaultBrowser Whether the app is currently the default browser.
 */
@Immutable
data class GeneralSettingsUiState(
    val selectedTheme: ThemeOption,
    @StringRes val followDeviceTitleRes: Int,
    val localeSummary: String,
    val isDefaultBrowser: Boolean,
)

/** Test tags of the general settings screen. */
object GeneralSettingsTestTags {
    const val THEME_LIGHT = "general_settings_theme_light"
    const val THEME_DARK = "general_settings_theme_dark"
    const val THEME_FOLLOW_DEVICE = "general_settings_theme_follow_device"
    const val LANGUAGE = "general_settings_language"
    const val DEFAULT_BROWSER = "general_settings_default_browser"
}

/**
 * General settings screen with the theme, language and default browser preferences.
 *
 * @param state The [GeneralSettingsUiState] to display.
 * @param onThemeSelected Invoked with the theme option the user selected.
 * @param onLanguageClick Invoked when the language preference is clicked.
 * @param onDefaultBrowserClick Invoked when the default browser preference is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun GeneralSettingsScreen(
    state: GeneralSettingsUiState,
    onThemeSelected: (ThemeOption) -> Unit,
    onLanguageClick: () -> Unit,
    onDefaultBrowserClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier.fillMaxSize().verticalScroll(rememberScrollState()).semantics { testTagsAsResourceId = true }
    ) {
        PreferenceCategory(title = stringResource(R.string.preferences_theme))

        Column(modifier = Modifier.selectableGroup()) {
            RadioButtonPreference(
                title = stringResource(R.string.preference_light_theme),
                selected = state.selectedTheme == ThemeOption.Light,
                onClick = { onThemeSelected(ThemeOption.Light) },
                modifier = Modifier.testTag(GeneralSettingsTestTags.THEME_LIGHT),
            )
            RadioButtonPreference(
                title = stringResource(R.string.preference_dark_theme),
                selected = state.selectedTheme == ThemeOption.Dark,
                onClick = { onThemeSelected(ThemeOption.Dark) },
                modifier = Modifier.testTag(GeneralSettingsTestTags.THEME_DARK),
            )
            RadioButtonPreference(
                title = stringResource(state.followDeviceTitleRes),
                selected = state.selectedTheme == ThemeOption.FollowDevice,
                onClick = { onThemeSelected(ThemeOption.FollowDevice) },
                modifier = Modifier.testTag(GeneralSettingsTestTags.THEME_FOLLOW_DEVICE),
            )
        }

        TextPreference(
            title = stringResource(R.string.preference_language),
            summary = state.localeSummary,
            onClick = onLanguageClick,
            modifier = Modifier.testTag(GeneralSettingsTestTags.LANGUAGE),
        )

        SwitchPreference(
            title = stringResource(R.string.preference_default_browser2, stringResource(R.string.app_name)),
            checked = state.isDefaultBrowser,
            onCheckedChange = { onDefaultBrowserClick() },
            modifier = Modifier.testTag(GeneralSettingsTestTags.DEFAULT_BROWSER),
        )
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun GeneralSettingsScreenPreviewLight() {
    FocusTheme {
        GeneralSettingsScreenSample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun GeneralSettingsScreenPreviewDark() {
    FocusTheme {
        GeneralSettingsScreenSample()
    }
}

@Composable
private fun GeneralSettingsScreenSample() {
    GeneralSettingsScreen(
        state =
            GeneralSettingsUiState(
                selectedTheme = ThemeOption.FollowDevice,
                followDeviceTitleRes = R.string.preference_follow_device_theme,
                localeSummary = "System default",
                isDefaultBrowser = false,
            ),
        onThemeSelected = {},
        onLanguageClick = {},
        onDefaultBrowserClick = {},
        modifier = Modifier.background(colorResource(R.color.settings_background)),
    )
}
