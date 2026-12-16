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
import org.mozilla.focus.ui.preferences.SwitchPreference
import org.mozilla.focus.ui.theme.FocusTheme

/**
 * State of the secret settings screen.
 *
 * @property useNimbusPreview Whether the Nimbus preview collection is used for experiments.
 * @property useProductionRemoteSettingsServer Whether the production remote settings server is used.
 * @property useRemoteSearchConfiguration Whether the remote search configuration is used.
 * @property useSearchConfigV3 Whether the search configuration v3 is used.
 */
@Immutable
data class SecretSettingsUiState(
    val useNimbusPreview: Boolean,
    val useProductionRemoteSettingsServer: Boolean,
    val useRemoteSearchConfiguration: Boolean,
    val useSearchConfigV3: Boolean,
)

/** Test tags of the secret settings screen. */
object SecretSettingsTestTags {
    const val NIMBUS_PREVIEW = "secret_settings_nimbus_preview"
    const val REMOTE_SERVER_PROD = "secret_settings_remote_server_prod"
    const val REMOTE_SEARCH_CONFIGURATION = "secret_settings_remote_search_configuration"
    const val SEARCH_CONFIG_V3 = "secret_settings_search_config_v3"
}

/**
 * Secret settings screen with debug options.
 *
 * @param state The [SecretSettingsUiState] to display.
 * @param onNimbusPreviewChange Invoked with the requested value of the Nimbus preview switch.
 * @param onRemoteServerProdChange Invoked with the requested value of the remote settings server switch.
 * @param onRemoteSearchConfigurationChange Invoked with the requested value of the remote search configuration switch.
 * @param onSearchConfigV3Change Invoked with the requested value of the search configuration v3 switch.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun SecretSettingsScreen(
    state: SecretSettingsUiState,
    onNimbusPreviewChange: (Boolean) -> Unit,
    onRemoteServerProdChange: (Boolean) -> Unit,
    onRemoteSearchConfigurationChange: (Boolean) -> Unit,
    onSearchConfigV3Change: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier.fillMaxSize().verticalScroll(rememberScrollState()).semantics { testTagsAsResourceId = true }
    ) {
        SwitchPreference(
            title = stringResource(R.string.preference_use_nimbus_preview),
            checked = state.useNimbusPreview,
            onCheckedChange = onNimbusPreviewChange,
            modifier = Modifier.testTag(SecretSettingsTestTags.NIMBUS_PREVIEW),
        )
        SwitchPreference(
            title = stringResource(R.string.preferences_debug_settings_remote_settings_server),
            checked = state.useProductionRemoteSettingsServer,
            onCheckedChange = onRemoteServerProdChange,
            modifier = Modifier.testTag(SecretSettingsTestTags.REMOTE_SERVER_PROD),
        )
        SwitchPreference(
            title = stringResource(R.string.preferences_debug_settings_remote_search_configuration),
            checked = state.useRemoteSearchConfiguration,
            onCheckedChange = onRemoteSearchConfigurationChange,
            modifier = Modifier.testTag(SecretSettingsTestTags.REMOTE_SEARCH_CONFIGURATION),
        )
        SwitchPreference(
            title = stringResource(R.string.preferences_debug_settings_search_config_v3),
            checked = state.useSearchConfigV3,
            onCheckedChange = onSearchConfigV3Change,
            modifier = Modifier.testTag(SecretSettingsTestTags.SEARCH_CONFIG_V3),
        )
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun SecretSettingsScreenPreviewLight() {
    FocusTheme {
        SecretSettingsScreenSample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun SecretSettingsScreenPreviewDark() {
    FocusTheme {
        SecretSettingsScreenSample()
    }
}

@Composable
private fun SecretSettingsScreenSample() {
    SecretSettingsScreen(
        state =
            SecretSettingsUiState(
                useNimbusPreview = false,
                useProductionRemoteSettingsServer = true,
                useRemoteSearchConfiguration = true,
                useSearchConfigV3 = false,
            ),
        onNimbusPreviewChange = {},
        onRemoteServerProdChange = {},
        onRemoteSearchConfigurationChange = {},
        onSearchConfigV3Change = {},
        modifier = Modifier.background(colorResource(R.color.settings_background)),
    )
}
