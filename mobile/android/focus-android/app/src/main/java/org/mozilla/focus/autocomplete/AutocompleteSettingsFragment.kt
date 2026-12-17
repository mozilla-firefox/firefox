/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.autocomplete

import android.os.Bundle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import mozilla.components.browser.state.state.SessionState
import org.mozilla.focus.GleanMetrics.Autocomplete
import org.mozilla.focus.R
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.settings.BaseComposeFragment
import org.mozilla.focus.state.AppAction
import org.mozilla.focus.state.Screen
import org.mozilla.focus.utils.SupportUtils

/** Settings UI for configuring autocomplete. */
class AutocompleteSettingsFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.preference_subitem_autocomplete

    private var uiState by mutableStateOf<AutocompleteSettingsUiState?>(null)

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
        AutocompleteSettingsScreen(
            state = state,
            onTopSitesChange = ::onTopSitesChange,
            onCustomSitesChange = ::onCustomSitesChange,
            onManageSitesClick = {
                requireComponents.appStore.dispatch(
                    AppAction.OpenSettings(page = Screen.Settings.Page.SearchAutocompleteList)
                )
            },
            onLearnMoreClick = ::openLearnMore,
        )
    }

    private fun readUiState(): AutocompleteSettingsUiState {
        val settings = requireComponents.settings
        return AutocompleteSettingsUiState(
            topSitesEnabled = settings.shouldAutocompleteFromShippedDomainList(),
            customSitesEnabled = settings.shouldAutocompleteFromCustomDomainList(),
        )
    }

    private fun onTopSitesChange(enabled: Boolean) {
        requireComponents.settings.setAutocompleteFromShippedDomainList(enabled)
        uiState = uiState?.copy(topSitesEnabled = enabled)
        Autocomplete.topSitesSettingChanged.record(Autocomplete.TopSitesSettingChangedExtra(enabled))
    }

    private fun onCustomSitesChange(enabled: Boolean) {
        requireComponents.settings.setAutocompleteFromCustomDomainList(enabled)
        uiState = uiState?.copy(customSitesEnabled = enabled)
        Autocomplete.favoriteSitesSettingChanged.record(Autocomplete.FavoriteSitesSettingChangedExtra(enabled))
    }

    private fun openLearnMore() {
        val tabId =
            requireComponents.tabsUseCases.addTab(
                SupportUtils.getSumoURLForTopic(
                    SupportUtils.getAppVersion(requireContext()),
                    SupportUtils.SumoTopic.AUTOCOMPLETE,
                ),
                source = SessionState.Source.Internal.Menu,
                selectTab = true,
                private = true,
            )
        requireComponents.appStore.dispatch(AppAction.OpenTab(tabId))
    }
}
