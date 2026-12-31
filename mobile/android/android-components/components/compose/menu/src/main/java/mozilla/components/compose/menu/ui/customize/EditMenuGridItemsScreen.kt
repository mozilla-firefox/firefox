/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import androidx.compose.animation.animateBounds
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.movableContentOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.LookaheadScope
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import kotlinx.coroutines.flow.first
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.menu.R
import mozilla.components.compose.menu.data.CustomizableMenuItem
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.ItemsChanged
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.PreviewClicked
import mozilla.components.compose.menu.store.CustomizableMenuItemsState
import mozilla.components.compose.menu.store.CustomizableMenuItemsStore
import mozilla.components.compose.menu.ui.MenuGridItem
import mozilla.components.compose.menu.ui.utils.DISABLED_ALPHA
import mozilla.components.compose.menu.ui.utils.editGridItemsPreviewData
import mozilla.components.lib.state.ext.observeAsComposableState

private const val EDIT_GRID_DROP_BAR_KEY = "editMenuGrid.dropBar"

/**
 * The item a pill shows, and where and how big it is.
 *
 * @property row The item.
 * @property outer How the row places the pill: its share of the width and whether it is drawn over the others.
 * @property size The size of the pill, animated with it.
 * @property inner Applies inside the animated bounds: height, bounds recording, semantics, look of the copy.
 */
@Immutable
internal data class PillLayout(
    val row: EditMenuItemsRow.Item,
    val outer: Modifier,
    val size: Modifier,
    val inner: Modifier,
)

/**
 * Content composable for the screen customizing the items of a menu section shown as a grid. The items are pills, the
 * shown ones in a row and the hidden ones in another row below.
 *
 * @param store The [CustomizableMenuItemsStore] managing the state and dispatching events for the items customization.
 * @param showTitles Whether to show the titles of the items.
 * @param modifier The [Modifier] to be applied to the layout.
 */
@Composable
fun EditMenuGridItemsContent(
    store: CustomizableMenuItemsStore,
    showTitles: Boolean,
    modifier: Modifier = Modifier,
) {
    val state by store.observeAsComposableState { it }
    val menuItems =
        remember(state.items, state.hiddenItems) {
            CustomizeMenuItems(
                shown = state.items.withoutIconless(),
                hidden = state.hiddenItems.withoutIconless(),
                expandedIds = emptySet(),
            )
        }

    CustomizeMenuCenteredList(modifier = modifier) { leftPadding, rightPadding ->
        if (!menuItems.isEmpty) {
            EditMenuGridItemsList(
                store = store,
                menuItems = menuItems,
                showTitles = showTitles,
                leftPadding = leftPadding,
                rightPadding = rightPadding,
            )
        }
    }
}

@Composable
private fun EditMenuGridItemsList(
    store: CustomizableMenuItemsStore,
    menuItems: CustomizeMenuItems,
    showTitles: Boolean,
    leftPadding: Dp,
    rightPadding: Dp,
) {
    val dragState = rememberGridDragState(menuItems)
    DropIndicationHaptics(
        items = menuItems,
        draggedKey = { dragState.draggedRow?.key },
        dropTarget = { dragState.dropTarget },
    )
    RefusedHideEffect(dragState, onRefused = { store.dispatch(attemptedHide(menuItems, it)) })

    Column(
        modifier =
            Modifier.fillMaxSize()
                .verticalScroll(rememberScrollState(), enabled = !dragState.isDragging)
                .padding(
                    PaddingValues.Absolute(
                        left = leftPadding,
                        right = rightPadding,
                        bottom = AcornTheme.layout.space.static300,
                    )
                )
    ) {
        CustomizeMenuDragBar(
            text = stringResource(R.string.mozac_menu_customize_drag_items_to_reorder),
            onPreviewClick = { store.dispatch(PreviewClicked) },
        )

        EditMenuGridPills(
            menuItems = menuItems,
            dragState = dragState,
            showTitles = showTitles,
            onDrop = { key, target ->
                (dragState.items.dropOutcome(key, target) as? DropOutcome.Moved)?.let {
                    store.saveMove(moved = it.items, movedItemId = key)
                }
            },
        )
    }
}

/**
 * The row of the shown items, the one of the hidden items below, and the dragged item over them. Has to be inside the
 * scrolling content, for scrolling not to animate the items.
 */
@Composable
private fun EditMenuGridPills(
    menuItems: CustomizeMenuItems,
    dragState: GridDragState,
    showTitles: Boolean,
    onDrop: (key: String, target: CustomizeMenuDropTarget) -> Unit,
) {
    LookaheadScope {
        val lookaheadScope = this
        // Each item keeps its node, and so its motion, when it moves between the rows and the copy under the finger.
        val pillContents = remember(showTitles) { mutableMapOf<String, @Composable (PillLayout) -> Unit>() }
        val pillOf: (String) -> @Composable (PillLayout) -> Unit = { key ->
            pillContents.getOrPut(key) {
                movableContentOf { layout: PillLayout ->
                    EditMenuGridPill(
                        row = layout.row,
                        showTitles = showTitles,
                        modifier =
                            layout.outer
                                .animateBounds(
                                    lookaheadScope = lookaheadScope,
                                    modifier = layout.size,
                                    boundsTransform = gridPillBoundsTransform(dragState, key),
                                )
                                .then(layout.inner),
                    )
                }
            }
        }
        val keys = (menuItems.shownRows + menuItems.hiddenRows).map { it.key }
        SideEffect { pillContents.keys.retainAll(keys) }

        Box(
            // Inside the scrolling content, to handle the touches on the items before they scroll it.
            modifier = Modifier.onPlaced(dragState::placeContent).gridItemsDrag(dragState, onDrop),
            contentAlignment = AbsoluteAlignment.TopLeft,
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                ShownPills(
                    menuItems = menuItems,
                    dragState = dragState,
                    lookaheadScope = lookaheadScope,
                    pillOf = pillOf,
                )

                CustomizeMenuHiddenTitle(
                    text = stringResource(R.string.mozac_menu_customize_hidden_items),
                    modifier = Modifier.onGloballyPositioned(dragState::placeHiddenTitle),
                )

                HiddenPills(
                    menuItems = menuItems,
                    dragState = dragState,
                    lookaheadScope = lookaheadScope,
                    pillOf = pillOf,
                )
            }

            GridDragOverlay(state = dragState) { layout -> pillOf(layout.row.key)(layout) }
        }
    }
}

/**
 * The row of the shown items without the dragged one. While one taken from it is dragged over it, the others keep their
 * width, with the free space at the end of the row, and the row stays as tall as it was.
 */
@Composable
private fun ShownPills(
    menuItems: CustomizeMenuItems,
    dragState: GridDragState,
    lookaheadScope: LookaheadScope,
    pillOf: (key: String) -> @Composable (PillLayout) -> Unit,
) {
    val density = LocalDensity.current
    val draggedRow = dragState.draggedRow
    val isDraggedFromHere = draggedRow != null && !draggedRow.isHidden
    val minHeight = if (isDraggedFromHere) with(density) { dragState.pickupRowHeight.toDp() } else 0.dp

    EditMenuGridRow(
        rows = menuItems.shownRows.pills().filter { it.key != draggedRow?.key },
        dragState = dragState,
        lookaheadScope = lookaheadScope,
        pillOf = pillOf,
        modifier = Modifier.onGloballyPositioned(dragState::placeVisibleRow).heightIn(min = minHeight),
        pillWidth =
            if (isDraggedFromHere && !dragState.isOverHiddenArea) {
                with(density) { dragState.shownPillWidth.toDp() }
            } else {
                null
            },
        barSlot = dragState.shownBarSlot,
    )
}

/**
 * The row of the hidden items without the dragged one, or the area to drag items into if there are no others. The items
 * make room for the bar at the end of the row when the dragged one is dropped there.
 */
@Composable
private fun HiddenPills(
    menuItems: CustomizeMenuItems,
    dragState: GridDragState,
    lookaheadScope: LookaheadScope,
    pillOf: (key: String) -> @Composable (PillLayout) -> Unit,
) {
    val rows = menuItems.hiddenRows.pills().filter { it.key != dragState.draggedRow?.key }
    if (rows.isEmpty()) {
        CustomizeMenuDropArea(
            text = stringResource(R.string.mozac_menu_customize_drag_items_to_hide),
            isDropTarget = dragState.dropTarget == CustomizeMenuDropTarget.EmptyHiddenArea,
            modifier = Modifier.onGloballyPositioned(dragState::placeHiddenArea),
        )
    } else {
        EditMenuGridRow(
            rows = rows,
            dragState = dragState,
            lookaheadScope = lookaheadScope,
            pillOf = pillOf,
            modifier = Modifier.onGloballyPositioned(dragState::placeHiddenArea),
            barSlot = if (dragState.showsHiddenBar) rows.size else null,
        )
    }
}

/**
 * Tells once per drag that the dragged item cannot be hidden, when it is dragged over the area holding the hidden ones.
 *
 * @param dragState State of dragging the items.
 * @param onRefused Called with the key of the dragged item.
 */
@Composable
private fun RefusedHideEffect(dragState: GridDragState, onRefused: (key: String) -> Unit) {
    val currentOnRefused by rememberUpdatedState(onRefused)
    val refusedKey = dragState.draggedRow?.key?.takeIf { dragState.items.cannotBeHidden(it) }
    LaunchedEffect(refusedKey) {
        if (refusedKey != null) {
            snapshotFlow { dragState.isOverHiddenArea }.first { it }
            currentOnRefused(refusedKey)
        }
    }
}

/**
 * A row of items shown as pills, equally tall.
 *
 * @param rows The items to show.
 * @param dragState State of dragging the items.
 * @param lookaheadScope Scope the items are animated in when their place or size changes.
 * @param pillOf The pill of the item with the given key, to be shown with a layout.
 * @param modifier The [Modifier] to be applied to the row, inside the space around it.
 * @param pillWidth Width of each item, or `null` for the items to share the width of the row equally.
 * @param barSlot Index of the item before which to show the bar telling where the dragged item is dropped, or the
 *   number of items to show it after them. `null` to not show it.
 */
@Composable
internal fun EditMenuGridRow(
    rows: List<EditMenuItemsRow.Item>,
    dragState: GridDragState,
    lookaheadScope: LookaheadScope,
    pillOf: (key: String) -> @Composable (PillLayout) -> Unit,
    modifier: Modifier = Modifier,
    pillWidth: Dp? = null,
    barSlot: Int? = null,
) {
    // The bar is `null`, in a flat list with the items for it to be the same node, and so to glide, when it moves.
    val children =
        buildList<EditMenuItemsRow.Item?> {
            addAll(rows)
            barSlot?.let { add(it, null) }
        }

    Row(
        modifier =
            // For the item dragged last to also glide over the items below this row.
            Modifier.zIndex(if (rows.any { it.key == dragState.lastDraggedKey }) 1f else 0f)
                .fillMaxWidth()
                .padding(
                    start = AcornTheme.layout.space.static200,
                    top = AcornTheme.layout.space.static100,
                    end = AcornTheme.layout.space.static200,
                    bottom = AcornTheme.layout.space.static300,
                )
                .then(modifier)
                .height(IntrinsicSize.Min),
        horizontalArrangement = Arrangement.spacedBy(AcornTheme.layout.space.static100),
    ) {
        children.forEach { row ->
            key(row?.key ?: EDIT_GRID_DROP_BAR_KEY) {
                if (row == null) {
                    GridDropBar(modifier = Modifier.zIndex(1f).animateBounds(lookaheadScope))
                } else {
                    pillOf(row.key)(rowPillLayout(row, dragState, pillWidth))
                }
            }
        }
    }
}

/**
 * How the pill of [row] is laid out in a row: [width] wide, or sharing the width of the row equally if it is `null`.
 */
@Composable
private fun RowScope.rowPillLayout(
    row: EditMenuItemsRow.Item,
    dragState: GridDragState,
    width: Dp?,
): PillLayout =
    PillLayout(
        row = row,
        outer =
            (if (width == null) Modifier.weight(1f) else Modifier).zIndex(
                if (row.key == dragState.lastDraggedKey) 1f else 0f
            ),
        size = if (width == null) Modifier else Modifier.width(width),
        inner = Modifier.fillMaxHeight().gridPillBounds(dragState, row.key),
    )

/**
 * An item shown as a pill.
 *
 * @param row The item to show.
 * @param showTitles Whether to show the title of the item.
 * @param modifier The [Modifier] to be applied to the pill.
 */
@Composable
internal fun EditMenuGridPill(
    row: EditMenuItemsRow.Item,
    showTitles: Boolean,
    modifier: Modifier = Modifier,
) {
    val item = row.item.item ?: return
    val icon = item.icon ?: return

    CustomizedGroupTheme(containerColor = if (row.isHidden) Color.Transparent else null) {
        MenuGridItem(
            title = if (showTitles) item.title.text else null,
            icon = icon,
            onClickEvent = null,
            onInteraction = {},
            modifier = modifier.then(if (row.isHidden) Modifier.hiddenBorder().alpha(DISABLED_ALPHA) else Modifier),
            contentDescription = item.contentDescription ?: if (showTitles) null else item.title.text,
            state = item.state,
            showContainer = true,
            shape = MaterialTheme.shapes.extraLarge,
            singleLineTitle = true,
        )
    }
}

/** These items with the ones without an icon kept in place but not shown, as they cannot be in a grid. */
private fun List<CustomizableMenuItem>.withoutIconless(): List<CustomizableMenuItem> = map {
    if (it.item?.icon == null) it.copy(item = null) else it
}

/** Save the order and visibility of [moved], keeping in the store the items [withoutIconless] leaves empty there. */
private fun CustomizableMenuItemsStore.saveMove(moved: CustomizeMenuItems, movedItemId: String) {
    val savedItems = (state.items + state.hiddenItems).associateBy { it.id }
    dispatch(
        ItemsChanged(
            items = moved.shown.map { savedItems[it.id] ?: it },
            hiddenItems = moved.hidden.map { savedItems[it.id] ?: it },
            movedItemId = movedItemId,
        )
    )
}

private fun List<EditMenuItemsRow>.pills(): List<EditMenuItemsRow.Item> = filterIsInstance<EditMenuItemsRow.Item>()

@PreviewLightDark
@Composable
private fun EditMenuGridItemsContentPreview() {
    AcornTheme {
        val store = remember {
            CustomizableMenuItemsStore(CustomizableMenuItemsState(items = editGridItemsPreviewData))
        }
        EditMenuGridItemsContent(store, showTitles = false)
    }
}
