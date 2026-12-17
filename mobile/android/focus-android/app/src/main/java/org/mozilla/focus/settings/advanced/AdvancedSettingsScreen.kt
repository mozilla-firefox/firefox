/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.advanced

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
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
import org.mozilla.focus.ui.preferences.PreferenceSectionHeader
import org.mozilla.focus.ui.preferences.SwitchPreference
import org.mozilla.focus.ui.preferences.TextPreference
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

/**
 * State of the advanced settings screen.
 *
 * @property remoteDebuggingEnabled Whether remote debugging via USB/Wi-Fi is enabled.
 * @property openLinksInExternalApp Whether supported links are opened in external apps.
 * @property leakCanaryEnabled Whether LeakCanary is enabled.
 * @property showLeakCanary Whether the LeakCanary preference is shown.
 * @property showSecretSettings Whether the secret settings entry is shown.
 */
@Immutable
data class AdvancedSettingsUiState(
    val remoteDebuggingEnabled: Boolean,
    val openLinksInExternalApp: Boolean,
    val leakCanaryEnabled: Boolean,
    val showLeakCanary: Boolean,
    val showSecretSettings: Boolean,
)

/** Test tags of the advanced settings screen. */
object AdvancedSettingsTestTags {
    const val REMOTE_DEBUGGING = "advanced_settings_remote_debugging"
    const val OPEN_LINKS_IN_APPS = "advanced_settings_open_links_in_apps"
    const val LEAKCANARY = "advanced_settings_leakcanary"
    const val SECRET_SETTINGS = "advanced_settings_secret_settings"
}

/**
 * Advanced settings screen with the developer tools preferences.
 *
 * @param state The [AdvancedSettingsUiState] to display.
 * @param onRemoteDebuggingChange Invoked with the requested value of the remote debugging switch.
 * @param onOpenLinksInAppsChange Invoked with the requested value of the open links in apps switch.
 * @param onLeakCanaryChange Invoked with the requested value of the LeakCanary switch.
 * @param onSecretSettingsClick Invoked when the secret settings preference is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun AdvancedSettingsScreen(
    state: AdvancedSettingsUiState,
    onRemoteDebuggingChange: (Boolean) -> Unit,
    onOpenLinksInAppsChange: (Boolean) -> Unit,
    onLeakCanaryChange: (Boolean) -> Unit,
    onSecretSettingsClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier.fillMaxSize().verticalScroll(rememberScrollState()).semantics { testTagsAsResourceId = true }
    ) {
        PreferenceSectionHeader(title = stringResource(R.string.preference_advanced_summary))

        SwitchPreference(
            title = stringResource(R.string.preference_remote_debugging),
            checked = state.remoteDebuggingEnabled,
            onCheckedChange = onRemoteDebuggingChange,
            modifier = Modifier.testTag(AdvancedSettingsTestTags.REMOTE_DEBUGGING),
        )
        SwitchPreference(
            title = stringResource(R.string.preferences_open_links_in_apps),
            checked = state.openLinksInExternalApp,
            onCheckedChange = onOpenLinksInAppsChange,
            modifier = Modifier.testTag(AdvancedSettingsTestTags.OPEN_LINKS_IN_APPS),
        )
        if (state.showLeakCanary) {
            SwitchPreference(
                title = stringResource(R.string.preference_leakcanary),
                checked = state.leakCanaryEnabled,
                onCheckedChange = onLeakCanaryChange,
                modifier = Modifier.testTag(AdvancedSettingsTestTags.LEAKCANARY),
            )
        }
        if (state.showSecretSettings) {
            TextPreference(
                title = stringResource(R.string.preference_secret_settings),
                verticalPadding = focusDimensions.paddingDefault,
                onClick = onSecretSettingsClick,
                modifier = Modifier.testTag(AdvancedSettingsTestTags.SECRET_SETTINGS),
            )
        }
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun AdvancedSettingsScreenPreviewLight() {
    FocusTheme {
        AdvancedSettingsScreenSample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun AdvancedSettingsScreenPreviewDark() {
    FocusTheme {
        AdvancedSettingsScreenSample()
    }
}

@Composable
private fun AdvancedSettingsScreenSample() {
    AdvancedSettingsScreen(
        state =
            AdvancedSettingsUiState(
                remoteDebuggingEnabled = false,
                openLinksInExternalApp = true,
                leakCanaryEnabled = true,
                showLeakCanary = true,
                showSecretSettings = true,
            ),
        onRemoteDebuggingChange = {},
        onOpenLinksInAppsChange = {},
        onLeakCanaryChange = {},
        onSecretSettingsClick = {},
        modifier = Modifier.background(colorResource(R.color.settings_background)),
    )
}
