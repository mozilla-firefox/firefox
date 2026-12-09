/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.searchsuggestions.ui

import androidx.appcompat.content.res.AppCompatResources
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.livedata.observeAsState
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.core.graphics.drawable.toBitmap
import mozilla.components.compose.browser.awesomebar.AwesomeBar
import mozilla.components.compose.browser.awesomebar.AwesomeBarDefaults
import mozilla.components.concept.awesomebar.AwesomeBar
import mozilla.components.feature.awesomebar.provider.SearchSuggestionProvider
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.components
import org.mozilla.focus.searchsuggestions.SearchSuggestionsViewModel
import org.mozilla.focus.searchsuggestions.State
import org.mozilla.focus.topsites.TopSitesOverlay
import org.mozilla.focus.ui.theme.focusColors

/**
 * Composable function that displays the search overlay.
 *
 * @param viewModel The ViewModel that provides the state and search query.
 * @param defaultSearchEngineName The name of the default search engine.
 * @param onListScrolled Callback function to be invoked when the list is scrolled.
 */
@Composable
fun SearchOverlay(
    viewModel: SearchSuggestionsViewModel,
    defaultSearchEngineName: String,
    onListScrolled: () -> Unit,
) {
    val state = viewModel.state.observeAsState()
    val query = viewModel.searchQuery.observeAsState()

    Box(modifier = Modifier.fillMaxSize().background(focusColors.surface)) {
        SearchOverlayContent(
            state = state.value,
            query = query.value,
            onSuggestionClicked = { title ->
                viewModel.selectSearchSuggestion(title, defaultSearchEngineName)
            },
            onAutoComplete = { suggestion ->
                suggestion.editSuggestion?.let { viewModel.setAutocompleteSuggestion(it) }
            },
            onListScrolled = onListScrolled,
        )
    }
}

@Composable
private fun SearchOverlayContent(
    state: State?,
    query: String?,
    onSuggestionClicked: (String) -> Unit,
    onAutoComplete: (AwesomeBar.Suggestion) -> Unit,
    onListScrolled: () -> Unit,
) {
    when (state) {
        is State.Disabled,
        is State.NoSuggestionsApi -> {
            if (query.isNullOrEmpty()) {
                TopSitesOverlay(modifier = Modifier.fillMaxWidth())
            }
        }
        is State.ReadyForSuggestions -> {
            if (query.isNullOrEmpty()) {
                TopSitesOverlay(modifier = Modifier.fillMaxWidth())
            } else {
                SearchSuggestions(
                    text = query,
                    onSuggestionClicked = { suggestion ->
                        if (suggestion is AwesomeBar.Suggestion) {
                            suggestion.title?.let { onSuggestionClicked(it) }
                        }
                    },
                    onAutoComplete = onAutoComplete,
                    onListScrolled = onListScrolled,
                )
            }
        }
        else -> {
            // no-op
        }
    }
}

@Composable
private fun SearchSuggestions(
    text: String,
    onSuggestionClicked: (AwesomeBar.SuggestionItem) -> Unit,
    onAutoComplete: (AwesomeBar.Suggestion) -> Unit,
    onListScrolled: () -> Unit,
) {
    val context = LocalContext.current
    val components = components

    val icon = AppCompatResources.getDrawable(context, iconsR.drawable.mozac_ic_search_24)?.toBitmap()
    val provider = remember {
        SearchSuggestionProvider(
            components.store,
            components.searchUseCases.newPrivateTabSearch,
            components.client,
            mode = SearchSuggestionProvider.Mode.MULTIPLE_SUGGESTIONS,
            private = true,
            showDescription = false,
            icon = icon,
        )
    }

    val nestedScrollConnection = remember {
        object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                onListScrolled.invoke()
                return Offset.Zero
            }
        }
    }

    Column(modifier = Modifier.fillMaxSize().nestedScroll(nestedScrollConnection)) {
        AwesomeBar(
            text = text,
            colors =
                AwesomeBarDefaults.colors(
                    background = focusColors.surface,
                    title = focusColors.onBackground,
                    description = focusColors.onBackground.copy(alpha = 0.6f),
                    autocompleteIcon = focusColors.onSurface,
                    groupTitle = focusColors.onBackground,
                ),
            providers = listOf(provider),
            onSuggestionClicked = onSuggestionClicked,
            onAutoComplete = onAutoComplete,
            onRemoveClicked = {
                // not supported
            },
        )
    }
}
