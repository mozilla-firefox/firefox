/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.tooling.preview.Preview
import org.mozilla.focus.R
import org.mozilla.focus.ui.preferences.TrailingIconPreference
import org.mozilla.focus.ui.theme.FocusTheme

/**
 * Mozilla settings screen listing Mozilla-related links and information.
 *
 * @param onAboutClick Invoked when the "About" row is clicked.
 * @param onHelpClick Invoked when the "Help" row is clicked.
 * @param onPrivacyNoticeClick Invoked when the "Privacy Notice" row is clicked.
 * @param onTermsOfUseClick Invoked when the "Terms of Use" row is clicked.
 * @param onLicensingInfoClick Invoked when the "Licensing information" row is clicked.
 * @param onLibrariesWeUseClick Invoked when the "Libraries that we use" row is clicked.
 * @param onCrashReportsClick Invoked when the "Crashes" row is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun MozillaSettingsScreen(
    onAboutClick: () -> Unit,
    onHelpClick: () -> Unit,
    onPrivacyNoticeClick: () -> Unit,
    onTermsOfUseClick: () -> Unit,
    onLicensingInfoClick: () -> Unit,
    onLibrariesWeUseClick: () -> Unit,
    onCrashReportsClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier.fillMaxSize().verticalScroll(rememberScrollState()).semantics { testTagsAsResourceId = true }
    ) {
        TrailingIconPreference(
            title = stringResource(R.string.preference_about, stringResource(R.string.app_name)),
            onClick = onAboutClick,
            modifier = Modifier.testTag(MozillaSettingsTestTags.ABOUT),
        )
        TrailingIconPreference(
            title = stringResource(R.string.menu_help),
            iconRes = R.drawable.ic_tab_new,
            onClick = onHelpClick,
            modifier = Modifier.testTag(MozillaSettingsTestTags.HELP),
        )
        TrailingIconPreference(
            title = stringResource(R.string.preference_privacy_notice),
            iconRes = R.drawable.ic_tab_new,
            onClick = onPrivacyNoticeClick,
            modifier = Modifier.testTag(MozillaSettingsTestTags.PRIVACY_NOTICE),
        )
        TrailingIconPreference(
            title = stringResource(R.string.menu_terms_of_use),
            iconRes = R.drawable.ic_tab_new,
            onClick = onTermsOfUseClick,
            modifier = Modifier.testTag(MozillaSettingsTestTags.TERMS_OF_USE),
        )
        TrailingIconPreference(
            title = stringResource(R.string.preference_licensing_info),
            iconRes = R.drawable.ic_tab_new,
            onClick = onLicensingInfoClick,
            modifier = Modifier.testTag(MozillaSettingsTestTags.LICENSING_INFO),
        )
        TrailingIconPreference(
            title = stringResource(R.string.preference_libraries_we_use),
            onClick = onLibrariesWeUseClick,
            modifier = Modifier.testTag(MozillaSettingsTestTags.LIBRARIES_WE_USE),
        )
        TrailingIconPreference(
            title = stringResource(R.string.preference_crashes),
            onClick = onCrashReportsClick,
            modifier = Modifier.testTag(MozillaSettingsTestTags.CRASH_REPORTS),
        )
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun MozillaSettingsScreenPreviewLight() {
    FocusTheme {
        MozillaSettingsScreenSample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun MozillaSettingsScreenPreviewDark() {
    FocusTheme {
        MozillaSettingsScreenSample()
    }
}

@Composable
private fun MozillaSettingsScreenSample() {
    MozillaSettingsScreen(
        onAboutClick = {},
        onHelpClick = {},
        onPrivacyNoticeClick = {},
        onTermsOfUseClick = {},
        onLicensingInfoClick = {},
        onLibrariesWeUseClick = {},
        onCrashReportsClick = {},
        modifier = Modifier.background(colorResource(R.color.settings_background)),
    )
}
