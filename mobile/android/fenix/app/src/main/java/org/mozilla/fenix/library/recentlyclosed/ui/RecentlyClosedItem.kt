/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.recentlyclosed.ui

import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import mozilla.components.browser.state.state.recover.TabState
import mozilla.components.compose.base.list.SelectableFaviconListItem
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.support.ktx.util.UrlStringUtils
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

internal const val RECENTLY_CLOSED_ITEM_TEST_TAG = "recently_closed_item"

/**
 * A recently closed tab item.
 *
 * @param tab The recently closed [TabState] to display.
 * @param isSelected Whether the tab is selected.
 * @param isInSelectionMode Whether any tab is selected. The delete button is hidden in selection mode.
 * @param onClick Invoked when the item is clicked.
 * @param onLongClick Invoked when the item is long clicked.
 * @param onDeleteClick Invoked when the delete button is clicked.
 * @param modifier [Modifier] to be applied to the item.
 */
@Composable
internal fun RecentlyClosedItem(
    tab: TabState,
    isSelected: Boolean,
    isInSelectionMode: Boolean,
    onClick: () -> Unit,
    onLongClick: () -> Unit,
    onDeleteClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val displayUrl = remember(tab.url) { UrlStringUtils.toLosslessDisplayUrl(tab.url) }

    SelectableFaviconListItem(
        label = tab.title.ifEmpty { displayUrl },
        url = tab.url,
        isSelected = isSelected,
        modifier =
            modifier.testTag("$RECENTLY_CLOSED_ITEM_TEST_TAG.${tab.url}").semantics(mergeDescendants = true) {
                if (isInSelectionMode) {
                    selected = isSelected
                }
            },
        description = displayUrl,
        onClick = onClick,
        onLongClick = onLongClick,
        iconPainter = if (isInSelectionMode) null else painterResource(iconsR.drawable.mozac_ic_cross_24),
        iconDescription = stringResource(R.string.history_delete_item),
        onIconClick = onDeleteClick,
    )
}

private data class RecentlyClosedItemPreviewState(
    val tab: TabState,
    val isSelected: Boolean = false,
    val isInSelectionMode: Boolean = false,
)

private class RecentlyClosedItemPreviewParameterProvider :
    ThemedValueProvider<RecentlyClosedItemPreviewState>(
        baseValues =
            sequenceOf(
                RecentlyClosedItemPreviewState(tab = tab),
                RecentlyClosedItemPreviewState(tab = tab.copy(title = "")),
                RecentlyClosedItemPreviewState(tab = tab, isInSelectionMode = true),
                RecentlyClosedItemPreviewState(tab = tab, isSelected = true, isInSelectionMode = true),
            ),
        displayNames = listOf("Titled", "Untitled", "Selection mode", "Selected"),
    ) {
    private companion object {
        val tab =
            TabState(
                id = "1",
                url = "https://www.mozilla.org/en-US/firefox/",
                title = "Firefox - Protect your life online with privacy-first products",
            )
    }
}

@Preview
@Composable
private fun RecentlyClosedItemPreview(
    @PreviewParameter(RecentlyClosedItemPreviewParameterProvider::class)
    state: ThemedValue<RecentlyClosedItemPreviewState>
) {
    FirefoxTheme(state.theme) {
        Surface {
            RecentlyClosedItem(
                tab = state.value.tab,
                isSelected = state.value.isSelected,
                isInSelectionMode = state.value.isInSelectionMode,
                onClick = {},
                onLongClick = {},
                onDeleteClick = {},
            )
        }
    }
}
