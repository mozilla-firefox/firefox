/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import android.content.SharedPreferences
import android.os.Bundle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.preference.PreferenceManager
import mozilla.components.browser.state.state.SessionState
import mozilla.components.concept.engine.Engine
import mozilla.components.lib.auth.canUseBiometricFeature
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.focus.GleanMetrics.PrivacySettings
import org.mozilla.focus.GleanMetrics.TrackingProtectionExceptions
import org.mozilla.focus.R
import org.mozilla.focus.components.EngineProvider
import org.mozilla.focus.engine.EngineSharedPreferencesListener
import org.mozilla.focus.engine.EngineSharedPreferencesListener.ChangeSource
import org.mozilla.focus.engine.EngineSharedPreferencesListener.TrackerChanged
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.ext.settings
import org.mozilla.focus.nimbus.FocusNimbus
import org.mozilla.focus.settings.BaseComposeFragment
import org.mozilla.focus.state.AppAction
import org.mozilla.focus.state.Screen
import org.mozilla.focus.utils.SupportUtils

/** Settings fragment for privacy and security options. */
class PrivacySecuritySettingsFragment : BaseComposeFragment(), SharedPreferences.OnSharedPreferenceChangeListener {
    override val titleRes: Int = R.string.preference_privacy_and_security_header

    private val engineSharedPreferencesListener by lazy {
        EngineSharedPreferencesListener(requireContext())
    }

    private var uiState by mutableStateOf<PrivacySecuritySettingsUiState?>(null)

    private val preferences: SharedPreferences
        get() = PreferenceManager.getDefaultSharedPreferences(requireContext())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        uiState = readUiState(exceptionsEnabled = false)
    }

    override fun onResume() {
        super.onResume()
        updateBiometricsAvailability()
        updateStealthAvailability()
        uiState = readUiState(exceptionsEnabled = false)

        preferences.registerOnSharedPreferenceChangeListener(this)

        requireComponents.trackingProtectionUseCases.fetchExceptions.invoke { exceptions ->
            uiState = uiState?.copy(exceptionsEnabled = exceptions.isNotEmpty())
        }
    }

    override fun onPause() {
        preferences.unregisterOnSharedPreferenceChangeListener(this)
        super.onPause()
    }

    @Composable
    override fun Content() {
        val state = uiState ?: return
        PrivacySecuritySettingsScreen(
            state = state,
            onToolTipDismiss = ::onToolTipDismiss,
            onSettingChange = ::onSettingChange,
            onLearnMoreClick = ::onLearnMoreClick,
            onCookieOptionSelected = ::onCookieOptionSelected,
            onSitePermissionsClick = {
                requireComponents.appStore.dispatch(AppAction.OpenSettings(page = Screen.Settings.Page.SitePermissions))
            },
            onExceptionsClick = {
                TrackingProtectionExceptions.allowListOpened.record(NoExtras())
                requireComponents.appStore.dispatch(
                    AppAction.OpenSettings(page = Screen.Settings.Page.PrivacyExceptions)
                )
            },
        )
    }

    override fun onSharedPreferenceChanged(sharedPreferences: SharedPreferences, key: String?) {
        key?.let {
            recordTelemetry(it, sharedPreferences.all[key])
        }
        updateStealthAvailability()
        uiState = readUiState(exceptionsEnabled = uiState?.exceptionsEnabled ?: false)
    }

    private fun recordTelemetry(key: String, newValue: Any?) {
        when (key) {
            getString(R.string.pref_key_telemetry) ->
                PrivacySettings.telemetrySettingChanged.record(
                    PrivacySettings.TelemetrySettingChangedExtra(newValue as? Boolean)
                )
            getString(R.string.pref_key_safe_browsing) ->
                PrivacySettings.safeBrowsingSettingChanged.record(
                    PrivacySettings.SafeBrowsingSettingChangedExtra(newValue as? Boolean)
                )
            getString(R.string.pref_key_biometric) ->
                PrivacySettings.unlockSettingChanged.record(
                    PrivacySettings.UnlockSettingChangedExtra(newValue as? Boolean)
                )
            getString(R.string.pref_key_secure) ->
                PrivacySettings.stealthSettingChanged.record(
                    PrivacySettings.StealthSettingChangedExtra(newValue as? Boolean)
                )
            getString(R.string.pref_key_performance_enable_cookies) ->
                PrivacySettings.blockCookiesChanged.record(
                    PrivacySettings.BlockCookiesChangedExtra(newValue as? String)
                )
            else -> {
                // Telemetry for the change is recorded elsewhere.
            }
        }
    }

    private fun readUiState(exceptionsEnabled: Boolean): PrivacySecuritySettingsUiState {
        val settings = requireContext().settings
        val useBiometrics = settings.shouldUseBiometrics()
        return PrivacySecuritySettingsUiState(
            showToolTip =
                FocusNimbus.features.onboarding.value().isCfrEnabled &&
                    settings.shouldShowPrivacySecuritySettingsToolTip,
            blockAdTrackers = settings.shouldBlockAdTrackers(),
            blockAnalyticTrackers = settings.shouldBlockAnalyticTrackers(),
            blockSocialTrackers = settings.shouldBlockSocialTrackers(),
            blockOtherTrackers = settings.shouldBlockOtherTrackers(),
            blockWebFonts = settings.shouldBlockWebFonts(),
            blockJavaScript = settings.shouldBlockJavaScript(),
            cookieOptionIndex =
                resources
                    .getStringArray(R.array.cookies_options_entry_values)
                    .indexOf(settings.shouldBlockCookiesValue)
                    .takeIf { it >= 0 } ?: EngineProvider.DEFAULT_COOKIE_OPTION_INDEX,
            exceptionsEnabled = exceptionsEnabled,
            biometricEnabled = requireContext().canUseBiometricFeature(),
            useBiometrics = useBiometrics,
            secureModeEnabled = !useBiometrics,
            secureMode = settings.shouldUseSecureMode(),
            safeBrowsing = settings.shouldUseSafeBrowsing(),
            httpsOnly = settings.getHttpsOnlyMode() == Engine.HttpsOnlyMode.ENABLED,
            dailyUsagePing = settings.isDailyUsagePingEnabled,
        )
    }

    private fun updateBiometricsAvailability() {
        if (!requireContext().canUseBiometricFeature()) {
            requireComponents.settings.setUseBiometrics(false)
        }
    }

    private fun updateStealthAvailability() {
        val settings = requireComponents.settings
        if (settings.shouldUseBiometrics()) {
            settings.setUseSecureMode(true)
        }
    }

    private fun onSettingChange(setting: PrivacySecuritySetting, value: Boolean) =
        when (setting) {
            PrivacySecuritySetting.BLOCK_ADS ->
                onTrackerChange(requireComponents.settings::setBlockAdTrackers, TrackerChanged.ADVERTISING, value)
            PrivacySecuritySetting.BLOCK_ANALYTICS ->
                onTrackerChange(requireComponents.settings::setBlockAnalyticTrackers, TrackerChanged.ANALYTICS, value)
            PrivacySecuritySetting.BLOCK_SOCIAL ->
                onTrackerChange(requireComponents.settings::setBlockSocialTrackers, TrackerChanged.SOCIAL, value)
            PrivacySecuritySetting.BLOCK_OTHER ->
                onTrackerChange(requireComponents.settings::setBlockOtherTrackers, TrackerChanged.CONTENT, value)
            PrivacySecuritySetting.BLOCK_WEB_FONTS -> onBlockWebFontsChange(value)
            PrivacySecuritySetting.BLOCK_JAVASCRIPT -> onBlockJavaScriptChange(value)
            PrivacySecuritySetting.BIOMETRIC -> onBiometricChange(value)
            PrivacySecuritySetting.SECURE_MODE -> onSecureModeChange(value)
            PrivacySecuritySetting.SAFE_BROWSING -> onSafeBrowsingChange(value)
            PrivacySecuritySetting.HTTPS_ONLY -> onHttpsOnlyChange(value)
            PrivacySecuritySetting.DAILY_USAGE_PING -> onDailyUsagePingChange(value)
        }

    private fun onTrackerChange(save: (Boolean) -> Unit, tracker: TrackerChanged, value: Boolean) {
        save(value)
        uiState = readUiState(exceptionsEnabled = uiState?.exceptionsEnabled ?: false)
        engineSharedPreferencesListener.updateTrackingProtectionPolicy(
            ChangeSource.SETTINGS.source,
            tracker.tracker,
            value,
        )
    }

    private fun onBlockWebFontsChange(value: Boolean) {
        engineSharedPreferencesListener.updateWebFontsBlocking(value)
        requireComponents.settings.setBlockWebFonts(value)
        uiState = uiState?.copy(blockWebFonts = value)
    }

    private fun onBlockJavaScriptChange(value: Boolean) {
        engineSharedPreferencesListener.updateJavaScriptSetting(value)
        requireComponents.settings.setBlockJavaScript(value)
        uiState = uiState?.copy(blockJavaScript = value)
    }

    private fun onBiometricChange(value: Boolean) {
        requireComponents.settings.setUseBiometrics(value)
        uiState = uiState?.copy(useBiometrics = value)
        // We need to recreate the activity to apply the SECURE flags.
        requireActivity().recreate()
    }

    private fun onSecureModeChange(value: Boolean) {
        requireComponents.settings.setUseSecureMode(value)
        uiState = uiState?.copy(secureMode = value)
        // We need to recreate the activity to apply the SECURE flags.
        requireActivity().recreate()
    }

    private fun onSafeBrowsingChange(value: Boolean) {
        engineSharedPreferencesListener.updateSafeBrowsingPolicy(value)
        requireComponents.settings.setUseSafeBrowsing(value)
        uiState = uiState?.copy(safeBrowsing = value)
    }

    private fun onHttpsOnlyChange(value: Boolean) {
        requireComponents.engine.settings.httpsOnlyMode =
            if (value) Engine.HttpsOnlyMode.ENABLED else Engine.HttpsOnlyMode.DISABLED
        requireComponents.settings.setHttpsOnlyModeEnabled(value)
        uiState = uiState?.copy(httpsOnly = value)
    }

    private fun onDailyUsagePingChange(value: Boolean) {
        requireComponents.settings.isDailyUsagePingEnabled = value
        uiState = uiState?.copy(dailyUsagePing = value)
        if (value) {
            requireComponents.usageReportingMetricsService.start()
        } else {
            requireComponents.usageReportingMetricsService.stop()
        }
    }

    private fun onCookieOptionSelected(index: Int) {
        val value = resources.getStringArray(R.array.cookies_options_entry_values)[index]
        engineSharedPreferencesListener.updateTrackingProtectionPolicy(newCookieValue = value)
        requireComponents.settings.shouldBlockCookiesValue = value
        uiState = uiState?.copy(cookieOptionIndex = index)
    }

    private fun onToolTipDismiss() {
        requireContext().settings.shouldShowPrivacySecuritySettingsToolTip = false
        uiState = uiState?.copy(showToolTip = false)
    }

    private fun onLearnMoreClick(setting: PrivacySecuritySetting) {
        val url =
            when (setting) {
                PrivacySecuritySetting.SAFE_BROWSING -> SupportUtils.getSafeBrowsingURL()
                PrivacySecuritySetting.HTTPS_ONLY ->
                    SupportUtils.getGenericSumoURLForTopic(SupportUtils.SumoTopic.HTTPS_ONLY)
                PrivacySecuritySetting.DAILY_USAGE_PING ->
                    SupportUtils.getSumoURLForTopic(
                        SupportUtils.getAppVersion(requireContext()),
                        SupportUtils.SumoTopic.USAGE_PING_SETTINGS,
                    )
                else -> return
            }
        val tabId =
            requireComponents.tabsUseCases.addTab(
                url,
                source = SessionState.Source.Internal.Menu,
                selectTab = true,
                private = true,
            )
        requireComponents.appStore.dispatch(AppAction.OpenTab(tabId))
    }
}
