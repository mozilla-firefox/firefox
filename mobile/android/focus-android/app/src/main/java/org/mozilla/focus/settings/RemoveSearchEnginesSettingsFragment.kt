/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import android.os.Bundle
import androidx.compose.foundation.layout.RowScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import mozilla.components.browser.state.state.SearchState
import mozilla.components.browser.state.state.searchEngines
import mozilla.components.browser.state.state.selectedOrDefaultSearchEngine
import mozilla.components.lib.state.ext.observeAsComposableState
import org.mozilla.focus.GleanMetrics.SearchEngines
import org.mozilla.focus.R
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.state.AppAction

private const val CHECKED_ENGINE_IDS_KEY = "checked_engine_ids"

/** Settings fragment for removing search engines. */
class RemoveSearchEnginesSettingsFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.preference_search_remove_title

    private var checkedEngineIds by mutableStateOf(emptySet<String>())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        savedInstanceState?.getStringArrayList(CHECKED_ENGINE_IDS_KEY)?.let { checkedEngineIds = it.toSet() }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)

        outState.putStringArrayList(CHECKED_ENGINE_IDS_KEY, ArrayList(checkedEngineIds))
    }

    @Composable
    override fun Content() {
        val searchState by requireComponents.store.observeAsComposableState { it.search }
        val engines = remember(searchState.searchEngines) { searchState.searchEngines.toSearchEngineItems() }
        RemoveSearchEnginesScreen(
            state =
                RemoveSearchEnginesUiState(
                    engines = engines,
                    defaultEngineId = searchState.selectedOrDefaultSearchEngine?.id,
                    checkedEngineIds = removableCheckedEngineIds(searchState),
                ),
            onEngineCheckedChange = ::onEngineCheckedChange,
        )
    }

    @Composable
    override fun RowScope.TopBarActions() {
        val searchState by requireComponents.store.observeAsComposableState { it.search }
        DeleteSearchEnginesAction(
            enabled = removableCheckedEngineIds(searchState).isNotEmpty(),
            onClick = ::removeCheckedEngines,
        )
    }

    private fun onEngineCheckedChange(engineId: String, checked: Boolean) {
        checkedEngineIds = if (checked) checkedEngineIds + engineId else checkedEngineIds - engineId
    }

    /**
     * Returns the checked engine ids that can be removed from [search]. Ids restored from the saved state can belong to
     * engines that no longer exist or that became the default engine.
     */
    private fun removableCheckedEngineIds(search: SearchState): Set<String> {
        val defaultEngineId = search.selectedOrDefaultSearchEngine?.id
        val engineIds = search.searchEngines.mapTo(HashSet()) { it.id }
        return checkedEngineIds.filterTo(HashSet()) { id -> id != defaultEngineId && id in engineIds }
    }

    private fun removeCheckedEngines() {
        val searchState = requireComponents.store.state.search
        val enginesToRemove = removableCheckedEngineIds(searchState)
        val removedEngines = searchState.searchEngines.filter { searchEngine -> searchEngine.id in enginesToRemove }

        removedEngines.forEach { searchEngine -> requireComponents.searchUseCases.removeSearchEngine(searchEngine) }

        SearchEngines.removeEngines.record(SearchEngines.RemoveEnginesExtra(removedEngines.size))

        requireComponents.appStore.dispatch(AppAction.NavigateUp(requireComponents.store.state.selectedTabId))
    }
}
