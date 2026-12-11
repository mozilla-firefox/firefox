/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.recentlyclosed.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CollectionInfo
import androidx.compose.ui.semantics.CollectionItemInfo
import androidx.compose.ui.semantics.collectionInfo
import androidx.compose.ui.semantics.collectionItemInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.PreviewParameter
import mozilla.components.browser.state.state.recover.TabState
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.list.IconListItem
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.browser.browsingmode.BrowsingMode
import org.mozilla.fenix.library.recentlyclosed.RecentlyClosedFragmentState
import org.mozilla.fenix.library.recentlyclosed.RecentlyClosedInteractor
import org.mozilla.fenix.library.recentlyclosed.fakes.FakeRecentlyClosedInteractor
import org.mozilla.fenix.theme.FirefoxTheme

internal const val RECENTLY_CLOSED_LIST_TEST_TAG = "recently_closed_list"

/**
 * The recently closed tabs screen.
 *
 * @param state The [RecentlyClosedFragmentState] to display.
 * @param interactor The [RecentlyClosedInteractor] that handles user interactions.
 */
@Composable
internal fun RecentlyClosedScreen(
    state: RecentlyClosedFragmentState,
    interactor: RecentlyClosedInteractor,
) {
    val selectedTabs = state.selectedTabs

    Scaffold(
        topBar = {
            RecentlyClosedTopAppBar(
                selectedTabCount = selectedTabs.size,
                onNavigateUp = interactor::onNavigateUp,
                onClose = interactor::onClose,
                onShare = { interactor.onShareTabs(selectedTabs) },
                onOpenInNewTab = { interactor.onOpenTabs(selectedTabs, BrowsingMode.Normal) },
                onOpenInPrivateTab = { interactor.onOpenTabs(selectedTabs, BrowsingMode.Private) },
                onDelete = { interactor.onDeleteTabs(selectedTabs) },
            )
        },
        contentWindowInsets = WindowInsets(),
    ) { paddingValues ->
        RecentlyClosedContent(
            state = state,
            interactor = interactor,
            modifier = Modifier.padding(paddingValues),
        )
    }
}

@Composable
private fun RecentlyClosedContent(
    state: RecentlyClosedFragmentState,
    interactor: RecentlyClosedInteractor,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxSize(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        IconListItem(
            label = stringResource(R.string.recently_closed_show_full_history),
            modifier = Modifier.width(FirefoxTheme.layout.size.containerMaxWidth),
            onClick = interactor::onNavigateToHistory,
            beforeIconPainter = painterResource(iconsR.drawable.mozac_ic_history_24),
        )

        if (state.items.isEmpty()) {
            RecentlyClosedEmptyState()
        } else {
            RecentlyClosedList(
                items = state.items,
                selectedTabs = state.selectedTabs,
                interactor = interactor,
            )
        }
    }
}

@Composable
private fun RecentlyClosedEmptyState() {
    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = stringResource(R.string.recently_closed_empty_message),
            color = MaterialTheme.colorScheme.onSurface,
            style = FirefoxTheme.typography.headline6,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun RecentlyClosedList(
    items: List<TabState>,
    selectedTabs: Set<TabState>,
    interactor: RecentlyClosedInteractor,
) {
    val isInSelectionMode = selectedTabs.isNotEmpty()

    LazyColumn(
        modifier =
            Modifier.fillMaxSize().testTag(RECENTLY_CLOSED_LIST_TEST_TAG).semantics {
                collectionInfo = CollectionInfo(rowCount = items.size, columnCount = 1)
            },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        itemsIndexed(items = items, key = { _, tab -> tab.id }) { index, tab ->
            val isSelected = tab in selectedTabs
            val toggleSelection = {
                if (isSelected) {
                    interactor.deselect(tab)
                } else {
                    interactor.select(tab)
                }
            }

            RecentlyClosedItem(
                tab = tab,
                isSelected = isSelected,
                isInSelectionMode = isInSelectionMode,
                onClick = {
                    if (isInSelectionMode) {
                        toggleSelection()
                    } else {
                        interactor.open(tab)
                    }
                },
                onLongClick = toggleSelection,
                onDeleteClick = { interactor.onDelete(tab) },
                modifier =
                    Modifier.width(FirefoxTheme.layout.size.containerMaxWidth).semantics {
                        collectionItemInfo =
                            CollectionItemInfo(
                                rowIndex = index,
                                rowSpan = 1,
                                columnIndex = 0,
                                columnSpan = 1,
                            )
                    },
            )
        }
    }
}

private class RecentlyClosedScreenPreviewParameterProvider :
    ThemedValueProvider<RecentlyClosedFragmentState>(
        baseValues =
            sequenceOf(
                RecentlyClosedFragmentState(items = tabs, selectedTabs = emptySet()),
                RecentlyClosedFragmentState(items = tabs, selectedTabs = setOf(tabs[1])),
                RecentlyClosedFragmentState(items = emptyList(), selectedTabs = emptySet()),
            ),
        displayNames = listOf("Tabs", "Tab selected", "Empty"),
    ) {
    private companion object {
        val tabs =
            listOf(
                TabState(id = "1", url = "https://www.mozilla.org/", title = "Mozilla"),
                TabState(id = "2", url = "https://developer.mozilla.org/", title = "MDN Web Docs"),
                TabState(id = "3", url = "https://example.com/"),
            )
    }
}

@FlexibleWindowPreview
@Composable
private fun RecentlyClosedScreenPreview(
    @PreviewParameter(RecentlyClosedScreenPreviewParameterProvider::class)
    state: ThemedValue<RecentlyClosedFragmentState>
) {
    FirefoxTheme(state.theme) {
        RecentlyClosedScreen(
            state = state.value,
            interactor = FakeRecentlyClosedInteractor(),
        )
    }
}
