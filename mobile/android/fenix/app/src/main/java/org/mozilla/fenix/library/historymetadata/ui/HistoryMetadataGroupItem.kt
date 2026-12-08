/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.historymetadata.ui

import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import mozilla.components.compose.base.list.SelectableFaviconListItem
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.concept.storage.HistoryMetadataKey
import mozilla.components.support.ktx.util.URLStringUtils
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.library.history.History
import org.mozilla.fenix.library.history.HistoryItemTimeGroup
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * A history search group item.
 *
 * @param item The [History.Metadata] to display.
 * @param isInSelectionMode Whether any item is selected. The delete button is hidden in selection mode.
 * @param onClick Invoked when the item is clicked.
 * @param onLongClick Invoked when the item is long clicked.
 * @param onDeleteClick Invoked when the delete button is clicked.
 * @param modifier [Modifier] to be applied to the item.
 */
@Composable
internal fun HistoryMetadataGroupItem(
    item: History.Metadata,
    isInSelectionMode: Boolean,
    onClick: () -> Unit,
    onLongClick: () -> Unit,
    onDeleteClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val displayUrl = remember(item.url) { URLStringUtils.toLosslessDisplayUrl(item.url) }

    SelectableFaviconListItem(
        label = item.title,
        url = item.url,
        isSelected = item.selected,
        modifier =
            modifier.semantics(mergeDescendants = true) {
                if (isInSelectionMode) {
                    selected = item.selected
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

private data class HistoryMetadataGroupItemPreviewState(
    val item: History.Metadata,
    val isInSelectionMode: Boolean = false,
)

private class HistoryMetadataGroupItemPreviewParameterProvider :
    ThemedValueProvider<HistoryMetadataGroupItemPreviewState>(
        baseValues =
            sequenceOf(
                HistoryMetadataGroupItemPreviewState(item = item),
                HistoryMetadataGroupItemPreviewState(item = item, isInSelectionMode = true),
                HistoryMetadataGroupItemPreviewState(item = item.copy(selected = true), isInSelectionMode = true),
            ),
        displayNames = listOf("Default", "Selection mode", "Selected"),
    ) {
    private companion object {
        val item =
            History.Metadata(
                position = 0,
                title = "Firefox - Protect your life online with privacy-first products",
                url = "https://www.mozilla.org/en-US/firefox/",
                visitedAt = 0,
                historyTimeGroup = HistoryItemTimeGroup(timestamp = 0),
                totalViewTime = 0,
                historyMetadataKey = HistoryMetadataKey("https://www.mozilla.org/en-US/firefox/", "firefox", null),
            )
    }
}

@Preview
@Composable
private fun HistoryMetadataGroupItemPreview(
    @PreviewParameter(HistoryMetadataGroupItemPreviewParameterProvider::class)
    state: ThemedValue<HistoryMetadataGroupItemPreviewState>
) {
    FirefoxTheme(state.theme) {
        Surface {
            HistoryMetadataGroupItem(
                item = state.value.item,
                isInSelectionMode = state.value.isInSelectionMode,
                onClick = {},
                onLongClick = {},
                onDeleteClick = {},
            )
        }
    }
}
