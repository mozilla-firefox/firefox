/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.autocomplete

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
import org.mozilla.focus.ui.preferences.SwitchLearnMorePreference
import org.mozilla.focus.ui.preferences.TextPreference
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

/**
 * State of the URL autocomplete settings screen.
 *
 * @property topSitesEnabled Whether URLs of the domains shipped with the app are autocompleted.
 * @property customSitesEnabled Whether URLs of the domains added by the user are autocompleted.
 */
@Immutable
data class AutocompleteSettingsUiState(
    val topSitesEnabled: Boolean,
    val customSitesEnabled: Boolean,
)

/** Test tags of the URL autocomplete settings screen. */
object AutocompleteSettingsTestTags {
    const val TOP_SITES = "autocomplete_settings_top_sites"
    const val TOP_SITES_LEARN_MORE = "autocomplete_settings_top_sites_learn_more"
    const val CUSTOM_SITES = "autocomplete_settings_custom_sites"
    const val CUSTOM_SITES_LEARN_MORE = "autocomplete_settings_custom_sites_learn_more"
    const val MANAGE_SITES = "autocomplete_settings_manage_sites"
}

/**
 * URL autocomplete settings screen.
 *
 * @param state The [AutocompleteSettingsUiState] to display.
 * @param onTopSitesChange Invoked with the requested value of the top sites switch.
 * @param onCustomSitesChange Invoked with the requested value of the custom sites switch.
 * @param onManageSitesClick Invoked when the manage sites preference is clicked.
 * @param onLearnMoreClick Invoked when one of the "Learn more" links is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun AutocompleteSettingsScreen(
    state: AutocompleteSettingsUiState,
    onTopSitesChange: (Boolean) -> Unit,
    onCustomSitesChange: (Boolean) -> Unit,
    onManageSitesClick: () -> Unit,
    onLearnMoreClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val appName = stringResource(R.string.app_name)

    Column(
        modifier =
            modifier.fillMaxSize().verticalScroll(rememberScrollState()).semantics { testTagsAsResourceId = true }
    ) {
        SwitchLearnMorePreference(
            title = stringResource(R.string.preference_switch_autocomplete_topsites),
            summary = stringResource(R.string.preference_autocomplete_topsite_summary2, appName),
            checked = state.topSitesEnabled,
            onCheckedChange = onTopSitesChange,
            onLearnMoreClick = onLearnMoreClick,
            modifier = Modifier.testTag(AutocompleteSettingsTestTags.TOP_SITES),
            learnMoreModifier = Modifier.testTag(AutocompleteSettingsTestTags.TOP_SITES_LEARN_MORE),
        )
        SwitchLearnMorePreference(
            title = stringResource(R.string.preference_switch_autocomplete_user_list),
            summary = stringResource(R.string.preference_autocomplete_user_list_summary2, appName),
            checked = state.customSitesEnabled,
            onCheckedChange = onCustomSitesChange,
            onLearnMoreClick = onLearnMoreClick,
            modifier = Modifier.testTag(AutocompleteSettingsTestTags.CUSTOM_SITES),
            learnMoreModifier = Modifier.testTag(AutocompleteSettingsTestTags.CUSTOM_SITES_LEARN_MORE),
        )
        TextPreference(
            title = stringResource(R.string.preference_autocomplete_subitem_manage_sites),
            verticalPadding = focusDimensions.paddingDefault,
            enabled = state.customSitesEnabled,
            onClick = onManageSitesClick,
            modifier = Modifier.testTag(AutocompleteSettingsTestTags.MANAGE_SITES),
        )
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun AutocompleteSettingsScreenPreviewLight() {
    FocusTheme {
        AutocompleteSettingsScreenSample(AutocompleteSettingsUiState(topSitesEnabled = true, customSitesEnabled = true))
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun AutocompleteSettingsScreenPreviewDark() {
    FocusTheme {
        AutocompleteSettingsScreenSample(
            AutocompleteSettingsUiState(topSitesEnabled = true, customSitesEnabled = false)
        )
    }
}

@Composable
private fun AutocompleteSettingsScreenSample(state: AutocompleteSettingsUiState) {
    AutocompleteSettingsScreen(
        state = state,
        onTopSitesChange = {},
        onCustomSitesChange = {},
        onManageSitesClick = {},
        onLearnMoreClick = {},
        modifier = Modifier.background(colorResource(R.color.settings_background)),
    )
}
