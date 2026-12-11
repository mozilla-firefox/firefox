/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import android.content.SharedPreferences
import android.os.Build
import android.os.Bundle
import androidx.annotation.VisibleForTesting
import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import androidx.preference.PreferenceManager
import mozilla.components.support.utils.Browsers
import org.mozilla.focus.R
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.locale.screen.LanguageStorage.Companion.LOCALE_SYSTEM_DEFAULT
import org.mozilla.focus.locale.screen.LocaleDescriptor
import org.mozilla.focus.state.AppAction
import org.mozilla.focus.state.Screen

/** Settings fragment for general application settings like theme and language. */
class GeneralSettingsFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.preference_category_general

    private var uiState by mutableStateOf<GeneralSettingsUiState?>(null)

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
        GeneralSettingsScreen(
            state = state,
            onThemeSelected = ::onThemeSelected,
            onLanguageClick = {
                requireComponents.appStore.dispatch(AppAction.OpenSettings(Screen.Settings.Page.Locale))
            },
            onDefaultBrowserClick = { requestDefaultBrowser(requireActivity()) },
        )
    }

    private fun readUiState(): GeneralSettingsUiState {
        val preferences = PreferenceManager.getDefaultSharedPreferences(requireContext())
        val selectedTheme =
            when {
                preferences.getBoolean(getString(R.string.pref_key_light_theme), false) -> ThemeOption.Light
                preferences.getBoolean(getString(R.string.pref_key_dark_theme), false) -> ThemeOption.Dark
                else -> ThemeOption.FollowDevice
            }
        val followDeviceTitleRes =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                R.string.preference_follow_device_theme
            } else {
                R.string.preference_auto_battery_theme
            }

        return GeneralSettingsUiState(
            selectedTheme = selectedTheme,
            followDeviceTitleRes = followDeviceTitleRes,
            localeSummary = getLocaleSummary().toString(),
            isDefaultBrowser = Browsers.isDefaultBrowser(requireContext()),
        )
    }

    private fun onThemeSelected(option: ThemeOption) {
        PreferenceManager.getDefaultSharedPreferences(requireContext()).edit {
            putBoolean(getString(R.string.pref_key_light_theme), option == ThemeOption.Light)
            putBoolean(getString(R.string.pref_key_dark_theme), option == ThemeOption.Dark)
            putBoolean(getString(R.string.pref_key_default_theme), option == ThemeOption.FollowDevice)
        }
        uiState = uiState?.copy(selectedTheme = option)

        when (option) {
            ThemeOption.Light -> setNewTheme(AppCompatDelegate.MODE_NIGHT_NO)
            ThemeOption.Dark -> setNewTheme(AppCompatDelegate.MODE_NIGHT_YES)
            ThemeOption.FollowDevice -> setDefaultTheme()
        }
    }

    @VisibleForTesting
    internal fun getLocaleSummary(): CharSequence {
        val sharedConfig: SharedPreferences = PreferenceManager.getDefaultSharedPreferences(requireContext())
        val value: String? =
            sharedConfig.getString(
                resources.getString(R.string.pref_key_locale),
                LOCALE_SYSTEM_DEFAULT,
            )

        val defaultLocaleSummary = getString(R.string.preference_language_systemdefault)

        return when {
            value.isNullOrEmpty() || value == LOCALE_SYSTEM_DEFAULT -> defaultLocaleSummary

            else -> getLocaleDescriptorNativeName(value) ?: defaultLocaleSummary
        }
    }

    @VisibleForTesting
    internal fun getLocaleDescriptorNativeName(localeTag: String): String? = LocaleDescriptor(localeTag).getNativeName()

    private fun setNewTheme(mode: Int) {
        if (AppCompatDelegate.getDefaultNightMode() == mode) return
        AppCompatDelegate.setDefaultNightMode(mode)
        activity?.recreate()

        requireComponents.engine.settings.preferredColorScheme = requireComponents.settings.getPreferredColorScheme()
        requireComponents.sessionUseCases.reload.invoke()
    }

    private fun setDefaultTheme() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM)
        } else {
            AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_AUTO_BATTERY)
        }
    }
}
