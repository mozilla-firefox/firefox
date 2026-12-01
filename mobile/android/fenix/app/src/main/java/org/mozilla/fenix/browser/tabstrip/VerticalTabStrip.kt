/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.browser.tabstrip

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.base.theme.PreviewThemeProvider
import mozilla.components.compose.base.theme.Theme
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.compose.ext.isItemPartiallyVisible
import org.mozilla.fenix.tabstray.browser.compose.ReorderableDragItemContainer
import org.mozilla.fenix.tabstray.browser.compose.createListReorderState
import org.mozilla.fenix.tabstray.browser.compose.detectListPressAndDrag
import org.mozilla.fenix.theme.FirefoxTheme

private val expandedWidth = 240.dp
private val collapsedWidth = 56.dp
private val collapsedTabItemSize = 40.dp
private val spaceBetweenTabs = 4.dp
private val horizontalPadding = 8.dp
private val edgeShadowWidth = 2.dp
private val edgeShadowColor = Color.Black.copy(alpha = 0.12f)

/**
 * The tab strip laid out as a column along the start edge of the screen. When [isCollapsed] it only shows the icon of
 * each tab.
 */
@Composable
internal fun VerticalTabStripContent(
    state: TabStripState,
    colors: TabStripColors,
    isCollapsed: Boolean,
    onToggleCollapsed: () -> Unit,
    onAddTabClick: () -> Unit,
    onCloseTabClick: (id: String, isPrivate: Boolean) -> Unit,
    onSelectedTabClick: (tabId: String, url: String) -> Unit,
    onMove: (tabId: String, targetId: String, placeAfter: Boolean) -> Unit,
) {
    val width by animateDpAsState(if (isCollapsed) collapsedWidth else expandedWidth)

    Column(
        modifier =
            Modifier.fillMaxHeight().background(brush = colors.backgroundBrush).width(width).drawEndEdgeShadow(),
        horizontalAlignment = if (isCollapsed) Alignment.CenterHorizontally else Alignment.Start,
    ) {
        Column(
            modifier = Modifier.weight(1f).padding(top = horizontalPadding),
            horizontalAlignment = if (isCollapsed) Alignment.CenterHorizontally else Alignment.Start,
        ) {
            VerticalTabsList(
                state = state,
                colors = colors,
                isCollapsed = isCollapsed,
                modifier = Modifier.weight(1f, fill = false).fillMaxWidth(),
                onCloseTabClick = onCloseTabClick,
                onSelectedTabClick = onSelectedTabClick,
                onMove = onMove,
            )

            IconButton(onClick = onAddTabClick, contentDescription = stringResource(R.string.add_tab)) {
                Icon(
                    painter = painterResource(iconsR.drawable.mozac_ic_plus_24),
                    tint = colors.addTabButtonColor,
                    contentDescription = null,
                )
            }
        }

        IconButton(
            onClick = onToggleCollapsed,
            contentDescription =
                stringResource(if (isCollapsed) R.string.tab_strip_expand else R.string.tab_strip_collapse),
        ) {
            Icon(
                painter =
                    painterResource(
                        if (isCollapsed) {
                            iconsR.drawable.mozac_ic_chevron_right_24
                        } else {
                            iconsR.drawable.mozac_ic_chevron_left_24
                        }
                    ),
                tint = colors.addTabButtonColor,
                contentDescription = null,
            )
        }
    }
}

private fun Modifier.drawEndEdgeShadow() = drawWithContent {
    drawContent()
    val shadowWidth = edgeShadowWidth.toPx()
    val isLtr = layoutDirection == LayoutDirection.Ltr
    val left = if (isLtr) size.width - shadowWidth else 0f
    val colors = listOf(Color.Transparent, edgeShadowColor)
    drawRect(
        brush =
            Brush.horizontalGradient(
                colors = if (isLtr) colors else colors.reversed(),
                startX = left,
                endX = left + shadowWidth,
            ),
        topLeft = Offset(left, 0f),
        size = Size(shadowWidth, size.height),
    )
}

@Composable
private fun VerticalTabsList(
    state: TabStripState,
    colors: TabStripColors,
    isCollapsed: Boolean,
    modifier: Modifier = Modifier,
    onCloseTabClick: (id: String, isPrivate: Boolean) -> Unit,
    onSelectedTabClick: (tabId: String, url: String) -> Unit,
    onMove: (tabId: String, targetId: String, placeAfter: Boolean) -> Unit,
) {
    val listState = rememberLazyListState()

    val reorderState =
        createListReorderState(
            listState = listState,
            onMove = { movedTab, adjacentTab ->
                onMove(
                    (movedTab.key as String),
                    (adjacentTab.key as String),
                    movedTab.index < adjacentTab.index,
                )
            },
            ignoredItems = emptyList(),
        )

    LazyColumn(
        modifier =
            modifier
                .detectListPressAndDrag(
                    reorderState = reorderState,
                    listState = listState,
                    shouldLongPressToDrag = true,
                )
                .selectableGroup(),
        state = listState,
        contentPadding = PaddingValues(horizontal = horizontalPadding),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        itemsIndexed(
            items = state.tabs,
            key = { _, item -> item.id },
        ) { index, itemState ->
            ReorderableDragItemContainer(
                state = reorderState,
                key = itemState.id,
                position = index,
            ) {
                val itemModifier = Modifier.padding(bottom = spaceBetweenTabs).animateItem()
                if (isCollapsed) {
                    CollapsedTabItem(
                        state = itemState,
                        colors = colors,
                        onCloseTabClick = onCloseTabClick,
                        onSelectedTabClick = onSelectedTabClick,
                        modifier = itemModifier,
                    )
                } else {
                    TabItem(
                        state = itemState.copy(isCloseButtonVisible = true),
                        onCloseTabClick = onCloseTabClick,
                        onSelectedTabClick = onSelectedTabClick,
                        colors = colors,
                        modifier = itemModifier.fillMaxWidth(),
                    )
                }
            }
        }
    }

    if (state.tabs.isEmpty()) return

    LaunchedEffect(state.tabs.last().id) {
        listState.scrollToItem(state.tabs.size)
    }

    val selectedTab = state.tabs.firstOrNull { it.isSelected }
    LaunchedEffect(selectedTab?.id) {
        if (selectedTab != null) {
            val selectedItemInfo = listState.layoutInfo.visibleItemsInfo.firstOrNull { it.key == selectedTab.id }

            if (selectedItemInfo == null || listState.isItemPartiallyVisible(selectedItemInfo)) {
                listState.animateScrollToItem(state.tabs.indexOf(selectedTab))
            }
        }
    }
}

@Composable
private fun CollapsedTabItem(
    state: TabStripItem,
    colors: TabStripColors,
    modifier: Modifier = Modifier,
    onCloseTabClick: (id: String, isPrivate: Boolean) -> Unit,
    onSelectedTabClick: (id: String, url: String) -> Unit,
) {
    val closeTabLabel = stringResource(R.string.close_tab)

    TabStripCard(
        modifier = modifier.size(collapsedTabItemSize),
        backgroundColor = colors.tabItemBackgroundColors.get(state.isSelected),
        border =
            if (state.isSelected) {
                BorderStroke(
                    width = 1.dp,
                    brush = FirefoxTheme.gradients.tabOutline.brush,
                )
            } else {
                null
            },
    ) {
        Box(
            modifier =
                Modifier.fillMaxSize()
                    .clickable { onSelectedTabClick(state.id, state.url) }
                    .semantics {
                        role = Role.Tab
                        selected = state.isSelected
                        contentDescription = state.title
                        customActions =
                            listOf(
                                CustomAccessibilityAction(label = closeTabLabel) {
                                    onCloseTabClick(state.id, state.isPrivate)
                                    true
                                }
                            )
                    },
            contentAlignment = Alignment.Center,
        ) {
            TabStripIcon(
                url = state.url,
                icon = state.icon,
            )
        }
    }
}

private val previewTabs =
    listOf(
        TabStripItem(
            id = "1",
            title = "Tab 1",
            url = "https://www.mozilla.org",
            isPrivate = false,
            isSelected = false,
        ),
        TabStripItem(
            id = "2",
            title = "Tab 2 with a very long title that should be truncated",
            url = "https://www.mozilla.org",
            isPrivate = false,
            isSelected = true,
        ),
        TabStripItem(
            id = "3",
            title = "Tab 3",
            url = "https://www.mozilla.org",
            isPrivate = false,
            isSelected = false,
        ),
    )

@Composable
private fun VerticalTabStripContentPreview(isCollapsed: Boolean) {
    Surface {
        VerticalTabStripContent(
            state =
                TabStripState(
                    tabs = previewTabs,
                    isPrivateMode = false,
                    tabCounterMenuItems = emptyList(),
                ),
            colors = TabStripColors.default(),
            isCollapsed = isCollapsed,
            onToggleCollapsed = {},
            onAddTabClick = {},
            onCloseTabClick = { _, _ -> },
            onSelectedTabClick = { _, _ -> },
            onMove = { _, _, _ -> },
        )
    }
}

@Preview(heightDp = 400)
@Composable
private fun VerticalTabStripPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    FirefoxTheme(theme) {
        VerticalTabStripContentPreview(isCollapsed = false)
    }
}

@Preview(heightDp = 400)
@Composable
private fun CollapsedVerticalTabStripPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    FirefoxTheme(theme) {
        VerticalTabStripContentPreview(isCollapsed = true)
    }
}
