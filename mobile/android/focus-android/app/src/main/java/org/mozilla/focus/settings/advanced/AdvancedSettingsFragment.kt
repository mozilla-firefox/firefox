/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.advanced

import android.content.SharedPreferences
import android.os.Bundle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import androidx.preference.PreferenceManager
import org.mozilla.focus.GleanMetrics.AdvancedSettings
import org.mozilla.focus.R
import org.mozilla.focus.ext.application
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.settings.BaseComposeFragment
import org.mozilla.focus.state.AppAction
import org.mozilla.focus.state.Screen
import org.mozilla.focus.utils.AppConstants.isDevBuild

/** Fragment responsible for displaying and managing advanced settings. */
class AdvancedSettingsFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.preference_category_advanced

    private var uiState by mutableStateOf<AdvancedSettingsUiState?>(null)

    private val preferences: SharedPreferences
        get() = PreferenceManager.getDefaultSharedPreferences(requireContext())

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
        AdvancedSettingsScreen(
            state = state,
            onRemoteDebuggingChange = ::onRemoteDebuggingChange,
            onOpenLinksInAppsChange = ::onOpenLinksInAppsChange,
            onLeakCanaryChange = ::onLeakCanaryChange,
            onSecretSettingsClick = {
                requireComponents.appStore.dispatch(AppAction.OpenSettings(page = Screen.Settings.Page.SecretSettings))
            },
        )
    }

    private fun readUiState(): AdvancedSettingsUiState {
        val settings = requireComponents.settings
        return AdvancedSettingsUiState(
            remoteDebuggingEnabled = settings.shouldEnableRemoteDebugging(),
            openLinksInExternalApp = settings.openLinksInExternalApp,
            leakCanaryEnabled = preferences.getBoolean(getString(R.string.pref_key_leakcanary), true),
            showLeakCanary = isDevBuild,
            showSecretSettings = requireComponents.appStore.state.secretSettingsEnabled,
        )
    }

    private fun onRemoteDebuggingChange(enabled: Boolean) {
        preferences.edit { putBoolean(getString(R.string.pref_key_remote_debugging), enabled) }
        uiState = uiState?.copy(remoteDebuggingEnabled = enabled)
        requireComponents.engine.settings.remoteDebuggingEnabled = enabled
        AdvancedSettings.remoteDebugSettingChanged.record(AdvancedSettings.RemoteDebugSettingChangedExtra(enabled))
    }

    private fun onOpenLinksInAppsChange(enabled: Boolean) {
        preferences.edit { putBoolean(getString(R.string.pref_key_open_links_in_external_app), enabled) }
        uiState = uiState?.copy(openLinksInExternalApp = enabled)
        AdvancedSettings.openLinksSettingChanged.record(AdvancedSettings.OpenLinksSettingChangedExtra(enabled))
    }

    private fun onLeakCanaryChange(enabled: Boolean) {
        preferences.edit { putBoolean(getString(R.string.pref_key_leakcanary), enabled) }
        uiState = uiState?.copy(leakCanaryEnabled = enabled)
        context?.application?.updateLeakCanaryState(enabled)
    }
}
