/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.advanced

import android.os.Bundle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlin.system.exitProcess
import org.mozilla.focus.R
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.settings.BaseComposeFragment

/** Settings fragment for secret/debug options. */
class SecretSettingsFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.preference_secret_settings

    private var uiState by mutableStateOf<SecretSettingsUiState?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        uiState = readUiState()
    }

    override fun onResume() {
        super.onResume()
        uiState = readUiState()
    }

    @Composable
    override fun Content() {
        val state = uiState ?: return
        SecretSettingsScreen(
            state = state,
            onNimbusPreviewChange = ::onNimbusPreviewChange,
            onRemoteServerProdChange = ::onRemoteServerProdChange,
            onRemoteSearchConfigurationChange = ::onRemoteSearchConfigurationChange,
            onSearchConfigV3Change = ::onSearchConfigV3Change,
        )
    }

    private fun readUiState(): SecretSettingsUiState {
        val settings = requireComponents.settings
        return SecretSettingsUiState(
            useNimbusPreview = settings.shouldUseNimbusPreview,
            useProductionRemoteSettingsServer = settings.useProductionRemoteSettingsServer,
            useRemoteSearchConfiguration = settings.useRemoteSearchConfiguration,
            useSearchConfigV3 = settings.useSearchConfigV3,
        )
    }

    private fun onNimbusPreviewChange(enabled: Boolean) {
        requireComponents.settings.shouldUseNimbusPreview = enabled
        uiState = uiState?.copy(useNimbusPreview = enabled)
        quitTheApp()
    }

    private fun onRemoteServerProdChange(enabled: Boolean) {
        requireComponents.settings.useProductionRemoteSettingsServer = enabled
        uiState = uiState?.copy(useProductionRemoteSettingsServer = enabled)
    }

    private fun onRemoteSearchConfigurationChange(enabled: Boolean) {
        if (enabled) {
            requireComponents.remoteSettingsSyncScheduler.registerForSync()
        } else {
            requireComponents.remoteSettingsSyncScheduler.unregisterForSync()
        }
        requireComponents.settings.useRemoteSearchConfiguration = enabled
        uiState = uiState?.copy(useRemoteSearchConfiguration = enabled)
    }

    private fun onSearchConfigV3Change(enabled: Boolean) {
        requireComponents.settings.useSearchConfigV3 = enabled
        uiState = uiState?.copy(useSearchConfigV3 = enabled)
    }

    private fun quitTheApp() {
        exitProcess(0)
    }
}
