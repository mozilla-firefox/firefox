/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.ui.dialog.DialogButtonConfig
import org.mozilla.focus.ui.dialog.FocusDialog
import org.mozilla.focus.ui.preferences.PreferenceSectionHeader
import org.mozilla.focus.ui.preferences.RadioButtonPreference
import org.mozilla.focus.ui.preferences.SwitchLearnMorePreference
import org.mozilla.focus.ui.preferences.SwitchPreference
import org.mozilla.focus.ui.preferences.TextPreference
import org.mozilla.focus.ui.preferences.TrailingIconPreference
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

/** Toggleable settings of the privacy and security screen. */
enum class PrivacySecuritySetting {
    BLOCK_ADS,
    BLOCK_ANALYTICS,
    BLOCK_SOCIAL,
    BLOCK_OTHER,
    BLOCK_WEB_FONTS,
    BLOCK_JAVASCRIPT,
    BIOMETRIC,
    SECURE_MODE,
    SAFE_BROWSING,
    HTTPS_ONLY,
    DAILY_USAGE_PING,
}

/**
 * State of the privacy and security settings screen.
 *
 * @property showToolTip Whether the tooltip is shown at the top of the screen.
 * @property blockAdTrackers Whether ad trackers are blocked.
 * @property blockAnalyticTrackers Whether analytic trackers are blocked.
 * @property blockSocialTrackers Whether social trackers are blocked.
 * @property blockOtherTrackers Whether other content trackers are blocked.
 * @property blockWebFonts Whether web fonts are blocked.
 * @property blockJavaScript Whether JavaScript is blocked.
 * @property cookieOptionIndex Index of the selected option in `R.array.cookies_options_entries`.
 * @property exceptionsEnabled Whether the exceptions row can be clicked.
 * @property biometricEnabled Whether the biometric row can be toggled.
 * @property useBiometrics Whether biometric unlock is on.
 * @property secureModeEnabled Whether the stealth row can be toggled.
 * @property secureMode Whether stealth mode is on.
 * @property safeBrowsing Whether safe browsing is on.
 * @property httpsOnly Whether HTTPS-Only mode is on.
 * @property dailyUsagePing Whether the daily usage ping is sent.
 */
@Immutable
data class PrivacySecuritySettingsUiState(
    val showToolTip: Boolean,
    val blockAdTrackers: Boolean,
    val blockAnalyticTrackers: Boolean,
    val blockSocialTrackers: Boolean,
    val blockOtherTrackers: Boolean,
    val blockWebFonts: Boolean,
    val blockJavaScript: Boolean,
    val cookieOptionIndex: Int,
    val exceptionsEnabled: Boolean,
    val biometricEnabled: Boolean,
    val useBiometrics: Boolean,
    val secureModeEnabled: Boolean,
    val secureMode: Boolean,
    val safeBrowsing: Boolean,
    val httpsOnly: Boolean,
    val dailyUsagePing: Boolean,
)

/** Test tags of the privacy and security settings screen. */
object PrivacySecuritySettingsTestTags {
    const val LIST = "privacy_settings_list"
    const val TOOL_TIP = "privacy_settings_tool_tip"
    const val BLOCK_ADS = "privacy_settings_block_ads"
    const val BLOCK_ANALYTICS = "privacy_settings_block_analytics"
    const val BLOCK_SOCIAL = "privacy_settings_block_social"
    const val BLOCK_OTHER = "privacy_settings_block_other"
    const val BLOCK_WEB_FONTS = "privacy_settings_block_web_fonts"
    const val BLOCK_JAVASCRIPT = "privacy_settings_block_javascript"
    const val COOKIES = "privacy_settings_cookies"
    const val COOKIES_DIALOG_OPTIONS = "privacy_settings_cookies_dialog_options"
    const val COOKIES_OPTION_PREFIX = "privacy_settings_cookies_option_"
    const val SITE_PERMISSIONS = "privacy_settings_site_permissions"
    const val EXCEPTIONS = "privacy_settings_exceptions"
    const val BIOMETRIC = "privacy_settings_biometric"
    const val SECURE_MODE = "privacy_settings_secure_mode"
    const val SAFE_BROWSING = "privacy_settings_safe_browsing"
    const val SAFE_BROWSING_LEARN_MORE = "privacy_settings_safe_browsing_learn_more"
    const val HTTPS_ONLY = "privacy_settings_https_only"
    const val HTTPS_ONLY_LEARN_MORE = "privacy_settings_https_only_learn_more"
    const val DAILY_USAGE_PING = "privacy_settings_daily_usage_ping"
    const val DAILY_USAGE_PING_LEARN_MORE = "privacy_settings_daily_usage_ping_learn_more"
}

/**
 * Privacy and security settings screen.
 *
 * @param state The [PrivacySecuritySettingsUiState] to display.
 * @param onToolTipDismiss Invoked when the tooltip close button is clicked.
 * @param onSettingChange Invoked with a [PrivacySecuritySetting] and its requested new value.
 * @param onLearnMoreClick Invoked with [PrivacySecuritySetting.SAFE_BROWSING], [PrivacySecuritySetting.HTTPS_ONLY] or
 *   [PrivacySecuritySetting.DAILY_USAGE_PING] when the "Learn more" link of that row is clicked.
 * @param onCookieOptionSelected Invoked with the index of the cookies option selected in the dialog.
 * @param onSitePermissionsClick Invoked when the site permissions row is clicked.
 * @param onExceptionsClick Invoked when the exceptions row is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun PrivacySecuritySettingsScreen(
    state: PrivacySecuritySettingsUiState,
    onToolTipDismiss: () -> Unit,
    onSettingChange: (PrivacySecuritySetting, Boolean) -> Unit,
    onLearnMoreClick: (PrivacySecuritySetting) -> Unit,
    onCookieOptionSelected: (Int) -> Unit,
    onSitePermissionsClick: () -> Unit,
    onExceptionsClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .testTag(PrivacySecuritySettingsTestTags.LIST)
                .semantics { testTagsAsResourceId = true }
    ) {
        if (state.showToolTip) {
            Box(Modifier.testTag(PrivacySecuritySettingsTestTags.TOOL_TIP)) {
                ToolTipContent(onDismissButton = onToolTipDismiss)
            }
            SectionDivider()
        }
        TrackingProtectionSection(state = state, onSettingChange = onSettingChange)
        SectionDivider()
        WebContentSection(state = state, onSettingChange = onSettingChange)
        SectionDivider()
        CookiesSection(
            cookieOptionIndex = state.cookieOptionIndex,
            exceptionsEnabled = state.exceptionsEnabled,
            onCookieOptionSelected = onCookieOptionSelected,
            onSitePermissionsClick = onSitePermissionsClick,
            onExceptionsClick = onExceptionsClick,
        )
        SectionDivider()
        SwitchingAppsSection(state = state, onSettingChange = onSettingChange)
        SectionDivider()
        SecuritySection(state = state, onSettingChange = onSettingChange, onLearnMoreClick = onLearnMoreClick)
        SectionDivider()
        DataChoicesSection(state = state, onSettingChange = onSettingChange, onLearnMoreClick = onLearnMoreClick)
    }
}

private const val DIVIDER_ALPHA = 0.12f

@Composable
private fun SectionDivider() {
    HorizontalDivider(thickness = 1.dp, color = colorResource(R.color.primaryText).copy(alpha = DIVIDER_ALPHA))
}

@Composable
private fun TrackingProtectionSection(
    state: PrivacySecuritySettingsUiState,
    onSettingChange: (PrivacySecuritySetting, Boolean) -> Unit,
) {
    PreferenceSectionHeader(title = stringResource(R.string.preference_category_tracking_protection3))
    SwitchPreference(
        title = stringResource(R.string.preference_privacy_block_ads),
        summary = stringResource(R.string.preference_privacy_block_ads_summary),
        checked = state.blockAdTrackers,
        onCheckedChange = { onSettingChange(PrivacySecuritySetting.BLOCK_ADS, it) },
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.BLOCK_ADS),
    )
    SwitchPreference(
        title = stringResource(R.string.preference_privacy_block_analytics),
        summary = stringResource(R.string.preference_privacy_block_analytics_summary),
        checked = state.blockAnalyticTrackers,
        onCheckedChange = { onSettingChange(PrivacySecuritySetting.BLOCK_ANALYTICS, it) },
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.BLOCK_ANALYTICS),
    )
    SwitchPreference(
        title = stringResource(R.string.preference_privacy_block_social),
        summary = stringResource(R.string.preference_privacy_block_social_summary),
        checked = state.blockSocialTrackers,
        onCheckedChange = { onSettingChange(PrivacySecuritySetting.BLOCK_SOCIAL, it) },
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.BLOCK_SOCIAL),
    )
    SwitchPreference(
        title = stringResource(R.string.preference_privacy_block_content),
        summary = stringResource(R.string.preference_privacy_block_content_summary2),
        checked = state.blockOtherTrackers,
        onCheckedChange = { onSettingChange(PrivacySecuritySetting.BLOCK_OTHER, it) },
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.BLOCK_OTHER),
    )
}

@Composable
private fun WebContentSection(
    state: PrivacySecuritySettingsUiState,
    onSettingChange: (PrivacySecuritySetting, Boolean) -> Unit,
) {
    PreferenceSectionHeader(title = stringResource(R.string.preference_category_web_content))
    SwitchPreference(
        title = stringResource(R.string.preference_performance_block_webfonts),
        summary = stringResource(R.string.preference_performance_block_webfonts_summary),
        checked = state.blockWebFonts,
        onCheckedChange = { onSettingChange(PrivacySecuritySetting.BLOCK_WEB_FONTS, it) },
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.BLOCK_WEB_FONTS),
    )
    SwitchPreference(
        title = stringResource(R.string.preference_performance_block_javascript),
        summary = stringResource(R.string.preference_performance_block_javascript_summary),
        checked = state.blockJavaScript,
        onCheckedChange = { onSettingChange(PrivacySecuritySetting.BLOCK_JAVASCRIPT, it) },
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.BLOCK_JAVASCRIPT),
    )
}

@Composable
private fun CookiesSection(
    cookieOptionIndex: Int,
    exceptionsEnabled: Boolean,
    onCookieOptionSelected: (Int) -> Unit,
    onSitePermissionsClick: () -> Unit,
    onExceptionsClick: () -> Unit,
) {
    var showCookiesDialog by rememberSaveable { mutableStateOf(false) }
    val cookieOptions = stringArrayResource(R.array.cookies_options_entries)

    PreferenceSectionHeader(title = stringResource(R.string.preference_category_cookies))
    TrailingIconPreference(
        title = stringResource(R.string.preference_privacy_category_cookies),
        summary = cookieOptions.getOrNull(cookieOptionIndex),
        iconRes = iconsR.drawable.mozac_ic_chevron_right_24,
        onClick = { showCookiesDialog = true },
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.COOKIES),
    )
    TextPreference(
        title = stringResource(R.string.preference_site_permissions),
        verticalPadding = focusDimensions.paddingDefault,
        onClick = onSitePermissionsClick,
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.SITE_PERMISSIONS),
    )
    TextPreference(
        title = stringResource(R.string.preference_exceptions),
        enabled = exceptionsEnabled,
        verticalPadding = focusDimensions.paddingDefault,
        onClick = onExceptionsClick,
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.EXCEPTIONS),
    )

    if (showCookiesDialog) {
        CookiesOptionsDialog(
            options = cookieOptions.toList(),
            selectedIndex = cookieOptionIndex,
            onOptionSelected = {
                onCookieOptionSelected(it)
                showCookiesDialog = false
            },
            onDismiss = { showCookiesDialog = false },
        )
    }
}

@Composable
private fun CookiesOptionsDialog(
    options: List<String>,
    selectedIndex: Int,
    onOptionSelected: (Int) -> Unit,
    onDismiss: () -> Unit,
) {
    FocusDialog(
        dialogTitle = stringResource(R.string.preference_privacy_category_cookies),
        dialogTextComposable = {
            Column(
                modifier =
                    Modifier.selectableGroup()
                        .testTag(PrivacySecuritySettingsTestTags.COOKIES_DIALOG_OPTIONS)
                        .semantics { testTagsAsResourceId = true }
            ) {
                options.forEachIndexed { index, option ->
                    RadioButtonPreference(
                        title = option,
                        selected = index == selectedIndex,
                        onClick = { onOptionSelected(index) },
                        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.COOKIES_OPTION_PREFIX + index),
                    )
                }
            }
        },
        onDismissRequest = onDismiss,
        dismissButtonConfig = DialogButtonConfig(text = stringResource(R.string.action_cancel), onClick = onDismiss),
    )
}

@Composable
private fun SwitchingAppsSection(
    state: PrivacySecuritySettingsUiState,
    onSettingChange: (PrivacySecuritySetting, Boolean) -> Unit,
) {
    PreferenceSectionHeader(title = stringResource(R.string.preference_category_switching_apps))
    SwitchPreference(
        title = stringResource(R.string.preference_security_biometric),
        summary = stringResource(R.string.preference_security_biometric_summary2, stringResource(R.string.app_name)),
        checked = state.useBiometrics,
        enabled = state.biometricEnabled,
        onCheckedChange = { onSettingChange(PrivacySecuritySetting.BIOMETRIC, it) },
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.BIOMETRIC),
    )
    SwitchPreference(
        title = stringResource(R.string.preference_privacy_secure_mode),
        summary = stringResource(R.string.preference_privacy_stealth_summary),
        checked = state.secureMode,
        enabled = state.secureModeEnabled,
        onCheckedChange = { onSettingChange(PrivacySecuritySetting.SECURE_MODE, it) },
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.SECURE_MODE),
    )
}

@Composable
private fun SecuritySection(
    state: PrivacySecuritySettingsUiState,
    onSettingChange: (PrivacySecuritySetting, Boolean) -> Unit,
    onLearnMoreClick: (PrivacySecuritySetting) -> Unit,
) {
    PreferenceSectionHeader(title = stringResource(R.string.preference_category_security))
    SwitchLearnMorePreference(
        title = stringResource(R.string.preference_safe_browsing_title),
        summary = stringResource(R.string.preference_safe_browsing_summary),
        checked = state.safeBrowsing,
        onCheckedChange = { onSettingChange(PrivacySecuritySetting.SAFE_BROWSING, it) },
        onLearnMoreClick = { onLearnMoreClick(PrivacySecuritySetting.SAFE_BROWSING) },
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.SAFE_BROWSING),
        learnMoreModifier = Modifier.testTag(PrivacySecuritySettingsTestTags.SAFE_BROWSING_LEARN_MORE),
    )
    SwitchLearnMorePreference(
        title = stringResource(R.string.preference_https_only_title),
        summary = stringResource(R.string.preference_https_only_summary3),
        checked = state.httpsOnly,
        onCheckedChange = { onSettingChange(PrivacySecuritySetting.HTTPS_ONLY, it) },
        onLearnMoreClick = { onLearnMoreClick(PrivacySecuritySetting.HTTPS_ONLY) },
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.HTTPS_ONLY),
        learnMoreModifier = Modifier.testTag(PrivacySecuritySettingsTestTags.HTTPS_ONLY_LEARN_MORE),
    )
}

@Composable
private fun DataChoicesSection(
    state: PrivacySecuritySettingsUiState,
    onSettingChange: (PrivacySecuritySetting, Boolean) -> Unit,
    onLearnMoreClick: (PrivacySecuritySetting) -> Unit,
) {
    PreferenceSectionHeader(title = stringResource(R.string.preference_category_data_choices))
    SwitchLearnMorePreference(
        title = stringResource(R.string.preference_daily_usage_ping_title),
        summary = stringResource(R.string.preference_daily_usage_ping_description),
        checked = state.dailyUsagePing,
        onCheckedChange = { onSettingChange(PrivacySecuritySetting.DAILY_USAGE_PING, it) },
        onLearnMoreClick = { onLearnMoreClick(PrivacySecuritySetting.DAILY_USAGE_PING) },
        modifier = Modifier.testTag(PrivacySecuritySettingsTestTags.DAILY_USAGE_PING),
        learnMoreModifier = Modifier.testTag(PrivacySecuritySettingsTestTags.DAILY_USAGE_PING_LEARN_MORE),
    )
}

private val PreviewState =
    PrivacySecuritySettingsUiState(
        showToolTip = true,
        blockAdTrackers = true,
        blockAnalyticTrackers = true,
        blockSocialTrackers = true,
        blockOtherTrackers = false,
        blockWebFonts = false,
        blockJavaScript = false,
        cookieOptionIndex = 3,
        exceptionsEnabled = false,
        biometricEnabled = true,
        useBiometrics = true,
        secureModeEnabled = false,
        secureMode = true,
        safeBrowsing = true,
        httpsOnly = true,
        dailyUsagePing = false,
    )

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO, heightDp = 1600)
@Composable
private fun PrivacySecuritySettingsScreenPreviewLight() {
    FocusTheme {
        PrivacySecuritySettingsScreenSample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES, heightDp = 1600)
@Composable
private fun PrivacySecuritySettingsScreenPreviewDark() {
    FocusTheme {
        PrivacySecuritySettingsScreenSample()
    }
}

@Composable
private fun PrivacySecuritySettingsScreenSample() {
    PrivacySecuritySettingsScreen(
        state = PreviewState,
        onToolTipDismiss = {},
        onSettingChange = { _, _ -> },
        onLearnMoreClick = {},
        onCookieOptionSelected = {},
        onSitePermissionsClick = {},
        onExceptionsClick = {},
        modifier = Modifier.background(colorResource(R.color.settings_background)),
    )
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun CookiesOptionsDialogPreview() {
    FocusTheme {
        CookiesOptionsDialog(
            options = stringArrayResource(R.array.cookies_options_entries).toList(),
            selectedIndex = 3,
            onOptionSelected = {},
            onDismiss = {},
        )
    }
}
