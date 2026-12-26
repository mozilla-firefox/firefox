/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.recentvisits.view

import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.FlowColumn
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.list.FaviconListItem
import mozilla.components.compose.base.list.IconListItem
import mozilla.components.compose.base.menu.DropdownMenu
import mozilla.components.compose.base.menu.MenuItem
import mozilla.components.compose.base.modifier.thenConditional
import mozilla.components.compose.base.text.Text
import mozilla.components.support.ktx.kotlin.trimmed
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.home.recentvisits.RecentlyVisitedItem
import org.mozilla.fenix.home.recentvisits.RecentlyVisitedItem.RecentHistoryGroup
import org.mozilla.fenix.home.recentvisits.RecentlyVisitedItem.RecentHistoryHighlight
import org.mozilla.fenix.home.topsites.ui.HomepageCard
import org.mozilla.fenix.theme.FirefoxTheme
import org.mozilla.fenix.wallpapers.WallpaperTheme

// Number of recently visited items per column.
private const val VISITS_PER_COLUMN = 3

private val recentlyVisitedItemMaxWidth = 320.dp

/**
 * A list of recently visited items.
 *
 * @param recentVisits List of [RecentlyVisitedItem] to display.
 * @param menuItems List of [RecentVisitMenuItem] shown long clicking a [RecentlyVisitedItem].
 * @param backgroundColor The background [Color] of each item.
 * @param onRecentVisitClick Invoked when the user clicks on a recent visit. The first parameter is the
 *   [RecentlyVisitedItem] that was clicked and the second parameter is the "page" or column number the item resides in.
 */
@Composable
@Suppress("CognitiveComplexMethod")
fun RecentlyVisited(
    recentVisits: List<RecentlyVisitedItem>,
    menuItems: List<RecentVisitMenuItem>,
    backgroundColor: Color = WallpaperTheme.cardBackgroundColor,
    onRecentVisitClick: (RecentlyVisitedItem, pageNumber: Int) -> Unit = { _, _ -> },
) {
    val isSingleColumn by remember(recentVisits) { derivedStateOf { recentVisits.size <= VISITS_PER_COLUMN } }
    val contentPadding = FirefoxTheme.layout.space.static200
    val horizontalArrangementSpacing = FirefoxTheme.layout.space.static400

    Row(
        modifier =
            Modifier.fillMaxWidth()
                .thenConditional(
                    modifier = Modifier.horizontalScroll(state = rememberScrollState()),
                    predicate = { !isSingleColumn },
                )
                .padding(
                    horizontal = contentPadding,
                    vertical = FirefoxTheme.layout.space.static100,
                )
    ) {
        HomepageCard(
            modifier = Modifier.fillMaxWidth(),
            backgroundColor = backgroundColor,
        ) {
            FlowColumn(
                modifier = Modifier.fillMaxWidth(),
                maxItemsInEachColumn = VISITS_PER_COLUMN,
                horizontalArrangement = Arrangement.spacedBy(horizontalArrangementSpacing),
            ) {
                recentVisits.forEachIndexed { index, recentVisit ->
                    // Don't display the divider when its the last item in a column or the last item
                    // in the table.
                    val showDivider = (index + 1) % VISITS_PER_COLUMN != 0 && index != recentVisits.lastIndex
                    val pageIndex = index / VISITS_PER_COLUMN
                    val pageNumber = pageIndex + 1

                    Box(
                        modifier =
                            if (isSingleColumn) {
                                Modifier.fillMaxWidth()
                            } else {
                                Modifier.widthIn(max = recentlyVisitedItemMaxWidth)
                            }
                    ) {
                        when (recentVisit) {
                            is RecentHistoryHighlight ->
                                RecentlyVisitedHistoryHighlight(
                                    recentVisit = recentVisit,
                                    menuItems = menuItems,
                                    onRecentVisitClick = {
                                        onRecentVisitClick(it, pageNumber)
                                    },
                                )

                            is RecentHistoryGroup ->
                                RecentlyVisitedHistoryGroup(
                                    recentVisit = recentVisit,
                                    menuItems = menuItems,
                                    onRecentVisitClick = {
                                        onRecentVisitClick(it, pageNumber)
                                    },
                                )
                        }

                        if (showDivider) {
                            HorizontalDivider(
                                modifier = Modifier.align(Alignment.BottomCenter).padding(horizontal = contentPadding)
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * A recently visited history group.
 *
 * @param recentVisit The [RecentHistoryGroup] to display.
 * @param menuItems List of [RecentVisitMenuItem] to display in a recent visit dropdown menu.
 * @param onRecentVisitClick Invoked when the user clicks on a recent visit.
 */
@Composable
private fun RecentlyVisitedHistoryGroup(
    recentVisit: RecentHistoryGroup,
    menuItems: List<RecentVisitMenuItem>,
    onRecentVisitClick: (RecentHistoryGroup) -> Unit = { _ -> },
) {
    var isMenuExpanded by remember { mutableStateOf(false) }
    val captionId =
        if (recentVisit.historyMetadata.size == 1) {
            R.string.history_search_group_site_1
        } else {
            R.string.history_search_group_sites_1
        }

    Box {
        IconListItem(
            label = recentVisit.title.trimmed(),
            modifier =
                Modifier.combinedClickable(
                    onClick = { onRecentVisitClick(recentVisit) },
                    onLongClick = { isMenuExpanded = true },
                ),
            beforeIconPainter = painterResource(iconsR.drawable.mozac_ic_tab_tray_24),
            description = stringResource(id = captionId, recentVisit.historyMetadata.size),
        )

        DropdownMenu(
            menuItems =
                menuItems.map { item ->
                    MenuItem.TextItem(Text.String(item.title)) { item.onClick(recentVisit) }
                },
            expanded = isMenuExpanded,
            modifier =
                Modifier.semantics {
                    testTagsAsResourceId = true
                    testTag = "recent.visit.menu"
                },
            onDismissRequest = { isMenuExpanded = false },
        )
    }
}

/**
 * A recently visited history item.
 *
 * @param recentVisit The [RecentHistoryHighlight] to display.
 * @param menuItems List of [RecentVisitMenuItem] to display in a recent visit dropdown menu.
 * @param onRecentVisitClick Invoked when the user clicks on a recent visit.
 */
@Composable
private fun RecentlyVisitedHistoryHighlight(
    recentVisit: RecentHistoryHighlight,
    menuItems: List<RecentVisitMenuItem>,
    onRecentVisitClick: (RecentHistoryHighlight) -> Unit = { _ -> },
) {
    var isMenuExpanded by remember { mutableStateOf(false) }

    Box {
        FaviconListItem(
            label = recentVisit.title.trimmed(),
            url = recentVisit.url,
            modifier =
                Modifier.combinedClickable(
                    onClick = { onRecentVisitClick(recentVisit) },
                    onLongClick = { isMenuExpanded = true },
                ),
        )

        DropdownMenu(
            expanded = isMenuExpanded,
            menuItems =
                menuItems.map { item ->
                    MenuItem.TextItem(Text.String(item.title)) { item.onClick(recentVisit) }
                },
            modifier =
                Modifier.semantics {
                    testTagsAsResourceId = true
                    testTag = "recent.visit.menu"
                },
            onDismissRequest = { isMenuExpanded = false },
        )
    }
}

@Composable
@PreviewLightDark
private fun RecentlyVisitedMultipleColumnsPreview() {
    FirefoxTheme {
        Surface {
            RecentlyVisited(
                recentVisits =
                    listOf(
                        RecentHistoryGroup(title = "running shoes"),
                        RecentHistoryGroup(title = "mozilla"),
                        RecentHistoryGroup(title = "firefox"),
                        RecentHistoryGroup(title = "pocket"),
                        RecentHistoryHighlight(title = "Mozilla", url = "www.mozilla.com"),
                    ),
                menuItems = emptyList(),
            )
        }
    }
}

@Composable
@PreviewLightDark
private fun RecentlyVisitedSingleColumnPreview() {
    FirefoxTheme {
        Surface {
            RecentlyVisited(
                recentVisits =
                    listOf(
                        RecentHistoryGroup(title = "running shoes"),
                        RecentHistoryHighlight(title = "Mozilla", url = "www.mozilla.com"),
                    ),
                menuItems = emptyList(),
            )
        }
    }
}

@Composable
@Preview(widthDp = 250)
private fun RecentlyVisitedSingleColumnSmallPreview() {
    RecentlyVisitedSingleColumnPreview()
}
