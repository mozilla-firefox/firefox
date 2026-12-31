/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CollectionInfo
import androidx.compose.ui.semantics.collectionInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.Dp
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.draggable.InteractionState
import mozilla.components.compose.draggable.ListInteractionState
import mozilla.components.compose.menu.R
import mozilla.components.compose.menu.data.ExpandableMenuItem
import mozilla.components.compose.menu.data.hasShownSubItems
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.AttemptedEmptySection
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.AttemptedHideRequiredItem
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.ExpansionToggled
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.ItemActionsShown
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.ItemsChanged
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.PreviewClicked
import mozilla.components.compose.menu.store.CustomizableMenuItemsState
import mozilla.components.compose.menu.store.CustomizableMenuItemsStore
import mozilla.components.compose.menu.store.MenuMoveMethod
import mozilla.components.compose.menu.ui.customize.CustomizeMenuItemKey.DRAG_BAR
import mozilla.components.compose.menu.ui.customize.CustomizeMenuItemKey.DROP_AREA
import mozilla.components.compose.menu.ui.customize.CustomizeMenuItemKey.HIDDEN_TITLE
import mozilla.components.compose.menu.ui.utils.A11yUpdatesAnnouncer
import mozilla.components.compose.menu.ui.utils.editMenuItemsHiddenPreviewData
import mozilla.components.compose.menu.ui.utils.editMenuItemsPreviewData
import mozilla.components.compose.menu.ui.utils.rememberA11yUpdatesAnnouncer
import mozilla.components.lib.state.ext.observeAsComposableState

/**
 * Content composable for the screen customizing the items of a menu section.
 *
 * @param store The [CustomizableMenuItemsStore] managing the state and dispatching events for the items customization.
 * @param modifier The [Modifier] to be applied to the layout.
 */
@Composable
fun EditMenuItemsContent(
    store: CustomizableMenuItemsStore,
    modifier: Modifier = Modifier,
) {
    val state by store.observeAsComposableState { it }
    val animatedIds =
        remember(state.items, state.hiddenItems) {
            (state.items + state.hiddenItems)
                .filter { it.item is ExpandableMenuItem && it.hasShownSubItems }
                .mapTo(mutableSetOf()) { it.id }
        }
    val expansions = rememberExpansionAnimations(animatedIds, state.expandedItemIds)
    val menuItems =
        remember(state.items, state.hiddenItems, state.expandedItemIds, expansions.collapsingIds) {
            CustomizeMenuItems(
                state.items,
                state.hiddenItems,
                state.expandedItemIds,
                collapsingIds = expansions.collapsingIds,
            )
        }
    val listState = rememberLazyListState()
    val dragState =
        rememberHideableListDragState(
            items = menuItems,
            listState = listState,
            itemInteractionHandler = remember(store, menuItems) { MoveItemsHandler(store, menuItems) },
            fixedItems = FIXED_ITEMS,
            onAttemptedHide = { (it as? String)?.let { id -> store.dispatch(attemptedHide(menuItems, id)) } },
        )

    CustomizeMenuCenteredList(modifier = modifier) { leftPadding, rightPadding ->
        EditMenuItemsList(
            store = store,
            menuItems = menuItems,
            dragState = dragState,
            expansions = expansions,
            leftPadding = leftPadding,
            rightPadding = rightPadding,
        )
    }
}

@Composable
private fun EditMenuItemsList(
    store: CustomizableMenuItemsStore,
    menuItems: CustomizeMenuItems,
    dragState: CustomizeMenuDragState<CustomizeMenuItems>,
    expansions: ExpansionAnimations,
    leftPadding: Dp,
    rightPadding: Dp,
) {
    val itemSpacing = AcornTheme.layout.space.static150
    val announcer = rememberA11yUpdatesAnnouncer()
    val actionsItemId = rememberSaveable { mutableStateOf<String?>(null) }
    val onShowActions = remember { { id: String -> actionsItemId.value = id } }
    val actions = rememberEditMenuItemsActions(store, menuItems, dragState, expansions, announcer, onShowActions)

    if (!menuItems.isEmpty) {
        LazyColumn(
            modifier =
                Modifier.fillMaxSize()
                    .onGloballyPositioned(dragState.interactionState::updateListLayoutCoordinates)
                    .semantics { collectionInfo = CollectionInfo(rowCount = -1, columnCount = 1) },
            state = dragState.listState,
            userScrollEnabled = !dragState.isDragging,
            contentPadding =
                PaddingValues.Absolute(
                    left = leftPadding,
                    right = rightPadding,
                    bottom = AcornTheme.layout.space.static300,
                ),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            item(key = DRAG_BAR) {
                CustomizeMenuDragBar(
                    text = stringResource(R.string.mozac_menu_customize_drag_items_to_reorder),
                    onPreviewClick = { store.dispatch(PreviewClicked) },
                    modifier = Modifier.overlapBelow(itemSpacing - AcornTheme.layout.space.static100),
                )
            }

            editMenuItemRows(
                menuItems.shownRows,
                firstIndex = 1,
                dragState,
                itemSpacing,
                actions,
                actionsItemId.value,
                expansions,
            )

            item(key = HIDDEN_TITLE) {
                HiddenSectionsItem(
                    title = stringResource(R.string.mozac_menu_customize_hidden_items),
                    dragState = dragState,
                    itemSpacing = itemSpacing,
                    animateChanges = !expansions.isAnimating,
                )
            }

            if (!dragState.hasHiddenItems) {
                item(key = DROP_AREA) {
                    DropAreaItem(
                        text = stringResource(R.string.mozac_menu_customize_drag_items_to_hide),
                        dragState = dragState,
                        animateChanges = !expansions.isAnimating,
                    )
                }
            }

            editMenuItemRows(
                menuItems.hiddenRows,
                dragState.firstHiddenIndex,
                dragState,
                itemSpacing,
                actions,
                actionsItemId.value,
                expansions,
            )
        }
    }

    EditMenuItemActionsSheetOf(
        itemId = actionsItemId.value,
        actions = actions,
        onDismissRequest = { actionsItemId.value = null },
    )

    // Drawn over the list, important to be the last element here.
    announcer.LiveRegion()
}

/**
 * Bottom sheet with the actions of the item with [itemId], shown only while the item has a row.
 *
 * @param itemId Id of the item, if any.
 * @param actions What the rows do.
 * @param onDismissRequest Called when the sheet is hidden, to stop showing it.
 */
@Composable
private fun EditMenuItemActionsSheetOf(
    itemId: String?,
    actions: EditMenuItemsActions,
    onDismissRequest: () -> Unit,
) {
    if (itemId == null) return
    val row =
        (actions.items.shownRows + actions.items.hiddenRows).firstOrNull { it.key == itemId } as? EditMenuItemsRow.Item
    val sheetActions =
        row?.let { r -> r.item.item?.let { editMenuItemActions(r, it.a11yName(), actions) } }
            ?.takeIf { it.isNotEmpty() }
            ?.map { entry -> entry.copy(result = entry.result?.takeIf { !it.isRefused }) }
    CustomizeMenuActionsSheet(
        actions = sheetActions,
        onAction = { action, announcement ->
            actions.onMove(itemId, action.result, announcement, MenuMoveMethod.ACTIONS_SHEET)
        },
        onDismissRequest = onDismissRequest,
    )
}

@Composable
private fun rememberEditMenuItemsActions(
    store: CustomizableMenuItemsStore,
    menuItems: CustomizeMenuItems,
    dragState: CustomizeMenuDragState<CustomizeMenuItems>,
    expansions: ExpansionAnimations,
    announcer: A11yUpdatesAnnouncer,
    onShowActions: (itemId: String) -> Unit,
): EditMenuItemsActions {
    val listState = dragState.listState
    val interactionState = dragState.interactionState
    return remember(store, menuItems, expansions, announcer, listState, interactionState, onShowActions) {
        fun canChange(): Boolean {
            val current = store.state
            val isStale =
                current.items != menuItems.shown ||
                    current.hiddenItems != menuItems.hidden ||
                    current.expandedItemIds != menuItems.expandedIds
            return !interactionState.isDragging() && !isStale && !expansions.isAnimating
        }

        EditMenuItemsActions(
            items = menuItems,
            onExpansionToggle = { itemId ->
                if (!interactionState.isDraggingOrDropping()) store.dispatch(ExpansionToggled(itemId))
            },
            onMove = { itemId, moved, announcement, method ->
                if (canChange()) {
                    moved.listIndexOf(itemId)?.let { listState.moveAndKeepVisible(itemId, it) }
                    store.dispatch(
                        ItemsChanged(
                            items = moved.shown,
                            hiddenItems = moved.hidden,
                            movedItemId = itemId,
                            method = method,
                        )
                    )
                    announcer.announce(announcement)
                }
            },
            onRejected = { itemId -> if (canChange()) store.dispatch(attemptedHide(menuItems, itemId)) },
            onShowActions = { itemId ->
                onShowActions(itemId)
                store.dispatch(ItemActionsShown(itemId))
            },
            announce = { announcement ->
                if (!interactionState.isDraggingOrDropping()) announcer.announce(announcement)
            },
        )
    }
}

/** What to dispatch when the user tries to hide the item with [itemId] of [items], which cannot be hidden. */
internal fun attemptedHide(items: CustomizeMenuItems, itemId: String): CustomizableMenuItemsAction =
    if (items.isLastShown(itemId) || !items.isRequired(itemId)) {
        AttemptedEmptySection(itemId)
    } else {
        AttemptedHideRequiredItem(itemId)
    }

private fun Modifier.overlapBelow(by: Dp): Modifier = layout { measurable, constraints ->
    val placeable = measurable.measure(constraints)
    layout(placeable.width, (placeable.height - by.roundToPx()).coerceAtLeast(0)) { placeable.place(0, 0) }
}

private fun ListInteractionState.isDragging() = draggedItem != InteractionState.List.None

private fun ListInteractionState.isDraggingOrDropping() = isDragging() || previousKeyOfDraggedItem != null

private fun LazyListScope.editMenuItemRows(
    rows: List<EditMenuItemsRow>,
    firstIndex: Int,
    dragState: CustomizeMenuDragState<CustomizeMenuItems>,
    itemSpacing: Dp,
    actions: EditMenuItemsActions,
    highlightedItemId: String?,
    expansions: ExpansionAnimations,
) {
    val parts = if (expansions.isAnimating) rows.expansionParts() else emptyMap()
    itemsIndexed(items = rows, key = { _, row -> row.key }) { index, row ->
        EditMenuItemRow(
            row = row,
            position = firstIndex + index,
            dragState = dragState,
            itemSpacing = itemSpacing,
            actions = actions,
            isHighlighted = row.key == highlightedItemId,
            expansionPart = parts[row.key],
            expansions = expansions,
        )
    }
}

@PreviewLightDark
@Composable
private fun EditMenuItemsContentPreview() {
    AcornTheme {
        val store = remember {
            CustomizableMenuItemsStore(
                CustomizableMenuItemsState(
                    items = editMenuItemsPreviewData,
                    hiddenItems = editMenuItemsHiddenPreviewData,
                    expandedItemIds = setOf("more"),
                )
            )
        }
        EditMenuItemsContent(store)
    }
}
