/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.autocomplete

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import mozilla.components.browser.domains.CustomDomains
import org.mozilla.focus.R
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.settings.BaseComposeFragment
import org.mozilla.focus.state.AppAction
import org.mozilla.focus.state.Screen

/** Settings fragment listing the custom autocomplete URLs entered by the user. */
class AutocompleteListFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.preference_autocomplete_subitem_manage_sites

    private val controller by lazy {
        AutocompleteListController(
            loadDomains = { CustomDomains.load(requireContext()) },
            saveDomains = { domains -> CustomDomains.save(requireContext(), domains) },
            removeDomain = { domain -> CustomDomains.remove(requireContext(), listOf(domain)) },
        )
    }

    override fun onResume() {
        super.onResume()
        controller.load()
    }

    @Composable
    override fun Content() {
        val domains = controller.domains
        val state = remember(domains) { AutocompleteListUiState(domains = domains.toCustomDomainItems()) }
        AutocompleteListScreen(
            state = state,
            onRemoveClick = { item -> controller.remove(item.domain) },
            onMove = controller::move,
            onMoveUp = { item -> controller.moveUp(item.domain) },
            onMoveDown = { item -> controller.moveDown(item.domain) },
            onAddClick = {
                requireComponents.appStore.dispatch(
                    AppAction.OpenSettings(page = Screen.Settings.Page.SearchAutocompleteAdd)
                )
            },
        )
    }
}
