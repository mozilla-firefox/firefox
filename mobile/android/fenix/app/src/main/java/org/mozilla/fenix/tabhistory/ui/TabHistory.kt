/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabhistory.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.rememberNestedScrollInteropConnection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.PreviewParameter
import kotlinx.coroutines.flow.filter
import mozilla.components.compose.base.BottomSheetHandle
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.list.FaviconListItem
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.support.ktx.util.URLStringUtils
import org.mozilla.fenix.R
import org.mozilla.fenix.tabhistory.TabHistoryInteractor
import org.mozilla.fenix.tabhistory.TabHistoryItem
import org.mozilla.fenix.tabhistory.fakes.FakeTabHistoryInteractor
import org.mozilla.fenix.theme.FirefoxTheme

internal const val TAB_HISTORY_LIST_TEST_TAG = "tab_history_list"
internal const val TAB_HISTORY_ITEM_TEST_TAG = "tab_history_item"

/**
 * The tab history sheet, listing the pages in a tab's session history with the newest at the top. The current page is
 * highlighted and scrolled into view when the sheet opens.
 *
 * @param items The [TabHistoryItem]s to display, ordered from the oldest to the newest.
 * @param interactor The [TabHistoryInteractor] that handles user interactions.
 * @param onRequestDismiss Invoked when the user asks to dismiss the sheet from its handle.
 */
@Composable
internal fun TabHistory(
    items: List<TabHistoryItem>,
    interactor: TabHistoryInteractor,
    onRequestDismiss: () -> Unit,
) {
    val listState = rememberLazyListState()
    ScrollToCurrentItem(listState = listState, currentIndex = items.indexOfFirst { it.isSelected })

    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        BottomSheetHandle(
            onRequestDismiss = onRequestDismiss,
            contentDescription = stringResource(R.string.a11y_action_label_collapse),
            modifier = Modifier.padding(top = FirefoxTheme.layout.space.static100),
        )

        Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static100))

        LazyColumn(
            modifier =
                Modifier.fillMaxWidth()
                    .nestedScroll(rememberNestedScrollInteropConnection())
                    .testTag(TAB_HISTORY_LIST_TEST_TAG),
            state = listState,
            reverseLayout = true,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            items(items = items, key = { it.index }) { item ->
                TabHistoryListItem(item = item, onClick = { interactor.goToHistoryItem(item) })
            }
        }
    }
}

/**
 * Scrolls the current item into view, and again whenever it changes (e.g. when the flushed history replaces the stale
 * state the sheet opens with) or the list's height changes (e.g. when the sheet settles or the device rotates).
 */
@Composable
private fun ScrollToCurrentItem(listState: LazyListState, currentIndex: Int) {
    LaunchedEffect(currentIndex) {
        if (currentIndex < 0) return@LaunchedEffect

        snapshotFlow { listState.layoutInfo.viewportSize.height }
            .filter { it > 0 }
            .collect { listState.scrollToItem(currentIndex) }
    }
}

@Composable
private fun TabHistoryListItem(item: TabHistoryItem, onClick: () -> Unit) {
    val selectedModifier =
        if (item.isSelected) {
            Modifier.background(MaterialTheme.colorScheme.secondaryContainer)
        } else {
            Modifier
        }

    FaviconListItem(
        label = item.title,
        url = item.url,
        modifier =
            Modifier.width(FirefoxTheme.layout.size.containerMaxWidth)
                .padding(horizontal = FirefoxTheme.layout.space.static200)
                .testTag("$TAB_HISTORY_ITEM_TEST_TAG.${item.url}")
                .then(selectedModifier)
                .semantics(mergeDescendants = true) {
                    selected = item.isSelected
                },
        description = URLStringUtils.toLosslessDisplayUrl(item.url),
        onClick = onClick,
    )
}

private class TabHistoryPreviewParameterProvider :
    ThemedValueProvider<List<TabHistoryItem>>(
        baseValues = sequenceOf(historyItems),
        displayNames = listOf("Tab history"),
    ) {
    private companion object {
        val historyItems =
            listOf(
                TabHistoryItem(title = "Mozilla", url = "https://www.mozilla.org", index = 0, isSelected = false),
                TabHistoryItem(
                    title = "MDN Web Docs",
                    url = "https://developer.mozilla.org",
                    index = 1,
                    isSelected = true,
                ),
                TabHistoryItem(title = "Example Domain", url = "https://example.com", index = 2, isSelected = false),
            )
    }
}

@FlexibleWindowPreview
@Composable
private fun TabHistoryPreview(
    @PreviewParameter(TabHistoryPreviewParameterProvider::class) items: ThemedValue<List<TabHistoryItem>>
) {
    FirefoxTheme(items.theme) {
        Surface {
            TabHistory(
                items = items.value,
                interactor = FakeTabHistoryInteractor(),
                onRequestDismiss = {},
            )
        }
    }
}
