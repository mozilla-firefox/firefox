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
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.LookaheadScope
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.base.theme.surfaceContainerSelected
import mozilla.components.compose.menu.R
import mozilla.components.compose.menu.data.CustomizableMenuItem
import mozilla.components.compose.menu.data.MenuItem
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.ItemActionsShown
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.ItemsChanged
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.PreviewClicked
import mozilla.components.compose.menu.store.CustomizableMenuItemsState
import mozilla.components.compose.menu.store.CustomizableMenuItemsStore
import mozilla.components.compose.menu.store.MenuMoveMethod
import mozilla.components.compose.menu.ui.MenuGridItem
import mozilla.components.compose.menu.ui.utils.A11yUpdatesAnnouncer
import mozilla.components.compose.menu.ui.utils.DISABLED_ALPHA
import mozilla.components.compose.menu.ui.utils.editGridItemsPreviewData
import mozilla.components.compose.menu.ui.utils.isTouchExplorationEnabled
import mozilla.components.compose.menu.ui.utils.moveAccessibilityFocusToTarget
import mozilla.components.compose.menu.ui.utils.rememberA11yUpdatesAnnouncer
import mozilla.components.lib.state.ext.observeAsComposableState

private const val EDIT_GRID_DROP_BAR_KEY = "editMenuGrid.dropBar"

private const val FOCUS_MOVE_TIMEOUT_MS = 300L

/**
 * The item last moved by an action, to be kept visible.
 *
 * @property key Key of the item.
 * @property isHidden Whether the item is now in the row of the hidden ones.
 * @property moveFocus Whether to give the accessibility focus to the item.
 */
private data class MovedPill(val key: String, val isHidden: Boolean, val moveFocus: Boolean = false)

/**
 * The item a pill shows, and where and how big it is.
 *
 * @property row The item.
 * @property outer How the row places the pill: its share of the width and whether it is drawn over the others.
 * @property size The size of the pill, animated with it.
 * @property inner Applies inside the animated bounds: height, bounds recording, semantics, look of the copy.
 * @property isHighlighted Whether to highlight the pill, as the one the open actions sheet acts on.
 */
@Immutable
internal data class PillLayout(
    val row: EditMenuItemsRow.Item,
    val outer: Modifier,
    val size: Modifier,
    val inner: Modifier,
    val isHighlighted: Boolean = false,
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
    val haptic = LocalHapticFeedback.current
    val announcer = rememberA11yUpdatesAnnouncer()
    var actionsItemId by rememberSaveable { mutableStateOf<String?>(null) }
    var movedPill by remember { mutableStateOf<MovedPill?>(null) }
    val shownRequester = remember { BringIntoViewRequester() }
    val hiddenRequester = remember { BringIntoViewRequester() }
    val actions = gridItemsActions(store, menuItems, dragState, announcer)

    MovedPillEffect(movedPill, shownRequester, hiddenRequester, onFinished = { movedPill = null })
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
            highlightedItemId = actionsItemId,
            shownRequester = shownRequester,
            hiddenRequester = hiddenRequester,
            pillSemantics = gridPillSemantics(menuItems, movedPill, actions, onMoved = { movedPill = it }),
            // Inside the scrolling content, to handle the touches on the items before they scroll it.
            modifier =
                Modifier.gridItemsDrag(
                    state = dragState,
                    onLongPress = {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        actionsItemId = it
                        store.dispatch(ItemActionsShown(it))
                    },
                    onDrop = { key, target ->
                        (dragState.items.dropOutcome(key, target) as? DropOutcome.Moved)?.let {
                            store.saveMove(moved = it.items, movedItemId = key, method = MenuMoveMethod.DRAG)
                        }
                    },
                ),
        )
    }

    EditMenuGridItemActionsSheetOf(
        itemId = actionsItemId,
        items = menuItems,
        onMove = { itemId, moved, announcement ->
            if (actions.onMove(itemId, moved, announcement, MenuMoveMethod.ACTIONS_SHEET)) {
                movedPill = MovedPill(itemId, isHidden = moved.isHidden(itemId))
            }
        },
        onDismissRequest = { actionsItemId = null },
    )

    // Drawn over the items, important to be the last element here.
    announcer.LiveRegion()
}

/**
 * What the actions of the items do, unless an item is dragged or the items changed since the actions were offered.
 *
 * @property onMove Called with the id of an item, the items as moved by an action, what to tell the user and how the
 *   user moved the item. Returns whether the item was moved.
 * @property onRejected Called with the id of an item when the user tries to hide it but it cannot be hidden.
 */
private class GridItemsActions(
    val onMove: (itemId: String, moved: CustomizeMenuItems, announcement: String, method: MenuMoveMethod) -> Boolean,
    val onRejected: (itemId: String) -> Unit,
)

private fun gridItemsActions(
    store: CustomizableMenuItemsStore,
    menuItems: CustomizeMenuItems,
    dragState: GridDragState,
    announcer: A11yUpdatesAnnouncer,
): GridItemsActions {
    fun canChange() = !dragState.isDragging && store.state.isShowing(menuItems)

    return GridItemsActions(
        onMove = { itemId, moved, announcement, method ->
            canChange().also { canChange ->
                if (canChange) {
                    store.saveMove(moved = moved, movedItemId = itemId, method = method)
                    announcer.announce(announcement)
                }
            }
        },
        onRejected = { itemId -> if (canChange()) store.dispatch(attemptedHide(menuItems, itemId)) },
    )
}

/**
 * What makes each item a node for accessibility services.
 *
 * @param menuItems The items of the section.
 * @param movedPill The item last moved by an action, if any.
 * @param actions What the actions of the items do.
 * @param onMoved Called with the item moved by one of the actions. While the user explores by touch, it is to get the
 *   focus if it is now in the other row, as it may lose it by leaving the row it was in.
 */
@Composable
private fun gridPillSemantics(
    menuItems: CustomizeMenuItems,
    movedPill: MovedPill?,
    actions: GridItemsActions,
    onMoved: (MovedPill) -> Unit,
): @Composable (EditMenuItemsRow.Item, MenuItem) -> Modifier {
    val isRtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    val context = LocalContext.current
    return { row, item ->
        Modifier.editMenuGridItemSemantics(
            row = row,
            item = item,
            items = menuItems,
            isRtl = isRtl,
            isAccessibilityFocusTarget =
                movedPill?.let { it.moveFocus && it.key == row.key && it.isHidden == row.isHidden } == true,
            onMove = { itemId, moved, announcement ->
                if (actions.onMove(itemId, moved, announcement, MenuMoveMethod.ACCESSIBILITY_ACTION)) {
                    val isHidden = moved.isHidden(itemId)
                    val moveFocus = isHidden != row.isHidden && context.isTouchExplorationEnabled()
                    onMoved(MovedPill(itemId, isHidden, moveFocus))
                }
            },
            onRejected = actions.onRejected,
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
    highlightedItemId: String?,
    shownRequester: BringIntoViewRequester,
    hiddenRequester: BringIntoViewRequester,
    pillSemantics: @Composable (EditMenuItemsRow.Item, MenuItem) -> Modifier,
    modifier: Modifier = Modifier,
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
                        isHighlighted = layout.isHighlighted,
                    )
                }
            }
        }
        val keys = (menuItems.shownRows + menuItems.hiddenRows).map { it.key }
        SideEffect { pillContents.keys.retainAll(keys) }

        Box(
            modifier = Modifier.onPlaced(dragState::placeContent).then(modifier),
            contentAlignment = AbsoluteAlignment.TopLeft,
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                ShownPills(
                    menuItems = menuItems,
                    dragState = dragState,
                    lookaheadScope = lookaheadScope,
                    highlightedItemId = highlightedItemId,
                    bringIntoViewRequester = shownRequester,
                    pillSemantics = pillSemantics,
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
                    highlightedItemId = highlightedItemId,
                    bringIntoViewRequester = hiddenRequester,
                    pillSemantics = pillSemantics,
                    pillOf = pillOf,
                )
            }

            GridDragOverlay(state = dragState) { layout -> pillOf(layout.row.key)(layout) }
        }
    }
}

/**
 * Scrolls the row the item of [movedPill] was moved to into view, as the list keeps a moved item visible, and then
 * gives the item the accessibility focus if asked to. The rows do not move while the items glide.
 *
 * @param movedPill The item last moved by an action, if any.
 * @param shownRequester Brings the row of the shown items into view.
 * @param hiddenRequester Brings the hidden items, or the area to drag items into, into view.
 * @param onFinished Called once the row is in view and the focus was moved, or was not after a while.
 */
@Composable
private fun MovedPillEffect(
    movedPill: MovedPill?,
    shownRequester: BringIntoViewRequester,
    hiddenRequester: BringIntoViewRequester,
    onFinished: () -> Unit,
) {
    val view = LocalView.current
    val currentOnFinished by rememberUpdatedState(onFinished)
    LaunchedEffect(movedPill) {
        if (movedPill != null) {
            (if (movedPill.isHidden) hiddenRequester else shownRequester).bringIntoView()
            if (movedPill.moveFocus) {
                withTimeoutOrNull(FOCUS_MOVE_TIMEOUT_MS) {
                    do withFrameNanos {} while (!view.moveAccessibilityFocusToTarget())
                }
            }
            currentOnFinished()
        }
    }
}

/**
 * Bottom sheet with the actions of the item with [itemId], shown only while the item has a pill.
 *
 * @param itemId Id of the item, if any.
 * @param items The items of the section.
 * @param onMove Called with the id of the item, the items as moved by the chosen action and what to tell the user.
 * @param onDismissRequest Called when the sheet is hidden, to stop showing it.
 */
@Composable
private fun EditMenuGridItemActionsSheetOf(
    itemId: String?,
    items: CustomizeMenuItems,
    onMove: (itemId: String, moved: CustomizeMenuItems, announcement: String) -> Unit,
    onDismissRequest: () -> Unit,
) {
    if (itemId == null) return
    val isRtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    val row = (items.shownRows + items.hiddenRows).pills().firstOrNull { it.key == itemId }
    val sheetActions =
        row?.let { r -> r.item.item?.let { editMenuGridItemActions(r, it.a11yName(), items, isRtl) } }
            ?.map { entry -> entry.copy(result = entry.result?.takeIf { !it.isRefused }) }
    CustomizeMenuActionsSheet(
        actions = sheetActions,
        onAction = { action, announcement -> onMove(itemId, action.result, announcement) },
        onDismissRequest = onDismissRequest,
    )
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
    highlightedItemId: String?,
    bringIntoViewRequester: BringIntoViewRequester,
    pillSemantics: @Composable (EditMenuItemsRow.Item, MenuItem) -> Modifier,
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
        highlightedItemId = highlightedItemId,
        pillSemantics = pillSemantics,
        pillOf = pillOf,
        modifier =
            Modifier.bringIntoViewRequester(bringIntoViewRequester)
                .onGloballyPositioned(dragState::placeVisibleRow)
                .heightIn(min = minHeight),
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
    highlightedItemId: String?,
    bringIntoViewRequester: BringIntoViewRequester,
    pillSemantics: @Composable (EditMenuItemsRow.Item, MenuItem) -> Modifier,
    pillOf: (key: String) -> @Composable (PillLayout) -> Unit,
) {
    val rows = menuItems.hiddenRows.pills().filter { it.key != dragState.draggedRow?.key }
    val areaModifier =
        Modifier.bringIntoViewRequester(bringIntoViewRequester).onGloballyPositioned(dragState::placeHiddenArea)
    if (rows.isEmpty()) {
        CustomizeMenuDropArea(
            text = stringResource(R.string.mozac_menu_customize_drag_items_to_hide),
            isDropTarget = dragState.dropTarget == CustomizeMenuDropTarget.EmptyHiddenArea,
            modifier = areaModifier,
        )
    } else {
        EditMenuGridRow(
            rows = rows,
            dragState = dragState,
            lookaheadScope = lookaheadScope,
            highlightedItemId = highlightedItemId,
            pillSemantics = pillSemantics,
            pillOf = pillOf,
            modifier = areaModifier,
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
 * @param highlightedItemId Id of the item to highlight, as the one the open actions sheet acts on, if any.
 * @param pillSemantics The [Modifier] making each item a node for accessibility services.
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
    highlightedItemId: String?,
    pillSemantics: @Composable (EditMenuItemsRow.Item, MenuItem) -> Modifier,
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
                    pillOf(row.key)(
                        rowPillLayout(
                            row = row,
                            dragState = dragState,
                            width = pillWidth,
                            isHighlighted = row.key == highlightedItemId,
                            semantics = row.item.item?.let { pillSemantics(row, it) } ?: Modifier,
                        )
                    )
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
    isHighlighted: Boolean,
    semantics: Modifier,
): PillLayout =
    PillLayout(
        row = row,
        outer =
            (if (width == null) Modifier.weight(1f) else Modifier).zIndex(
                if (row.key == dragState.lastDraggedKey) 1f else 0f
            ),
        size = if (width == null) Modifier else Modifier.width(width),
        inner = Modifier.fillMaxHeight().gridPillBounds(dragState, row.key).then(semantics),
        isHighlighted = isHighlighted,
    )

/**
 * An item shown as a pill.
 *
 * @param row The item to show.
 * @param showTitles Whether to show the title of the item.
 * @param modifier The [Modifier] to be applied to the pill.
 * @param isHighlighted Whether to highlight the pill, as the one the open actions sheet acts on.
 */
@Composable
internal fun EditMenuGridPill(
    row: EditMenuItemsRow.Item,
    showTitles: Boolean,
    modifier: Modifier = Modifier,
    isHighlighted: Boolean = false,
) {
    val item = row.item.item ?: return
    val icon = item.icon ?: return

    val containerColor =
        when {
            row.isHidden -> Color.Transparent
            isHighlighted -> MaterialTheme.colorScheme.surfaceContainerSelected
            else -> null
        }

    CustomizedGroupTheme(containerColor = containerColor) {
        MenuGridItem(
            title = if (showTitles) item.title.text else null,
            icon = icon,
            onClickEvent = null,
            onInteraction = {},
            modifier =
                modifier
                    .highlight(isHighlighted, row.isHidden, MaterialTheme.shapes.extraLarge)
                    .then(if (row.isHidden && !isHighlighted) Modifier.hiddenBorder() else Modifier)
                    .alpha(if (row.isHidden) DISABLED_ALPHA else 1f),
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
private fun CustomizableMenuItemsStore.saveMove(
    moved: CustomizeMenuItems,
    movedItemId: String,
    method: MenuMoveMethod,
) {
    val savedItems = (state.items + state.hiddenItems).associateBy { it.id }
    dispatch(
        ItemsChanged(
            items = moved.shown.map { savedItems[it.id] ?: it },
            hiddenItems = moved.hidden.map { savedItems[it.id] ?: it },
            movedItemId = movedItemId,
            method = method,
        )
    )
}

private fun CustomizeMenuItems.isHidden(itemId: String): Boolean = hidden.any { it.id == itemId }

/** Whether the items of this state are still [items], for a change based on them not to undo another one. */
private fun CustomizableMenuItemsState.isShowing(items: CustomizeMenuItems): Boolean =
    this.items.withoutIconless() == items.shown && hiddenItems.withoutIconless() == items.hidden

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
