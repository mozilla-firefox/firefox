/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyItemScope
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.unit.Dp
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.base.theme.surfaceContainerSelected
import mozilla.components.compose.draggable.InteractableDragItemContainer
import mozilla.components.compose.menu.data.ExpandableMenuItem
import mozilla.components.compose.menu.data.MenuItem
import mozilla.components.compose.menu.ui.ExpandableMenuItemHeader
import mozilla.components.compose.menu.ui.MenuItemState
import mozilla.components.compose.menu.ui.MenuListItem
import mozilla.components.compose.menu.ui.utils.DISABLED_ALPHA
import mozilla.components.compose.menu.ui.utils.DRAGGED_GROUP_ALPHA

/**
 * Key that matches no row, making the container skip the list's move and fade-out animations while rows change height
 * by an animation of their own.
 */
private data object RowsAnimatingKey

/**
 * A row of the list of the screen customizing the items of a menu section, which the user can drag if it is of an item
 * which is not expanded or collapsing, while no expandable item animates.
 *
 * @param row What to show.
 * @param position Position in the list of the row.
 * @param dragState State of dragging the items of the screen.
 * @param itemSpacing Space above each row of the list, but for the rows of sub-items, which have static100.
 * @param actions What the rows do for accessibility services, when an expandable item is expanded or collapsed, and
 *   when the user long presses a drag handle.
 * @param isHighlighted Whether to highlight the row, as the one the open actions sheet acts on.
 * @param expansionPart Window of its group's expansion in which this row, or the divider above its expandable item, is
 *   revealed, if any.
 * @param expansions Expansion animation state for the screen.
 * @param modifier The [Modifier] to be applied to the row.
 */
@Suppress("LongParameterList")
@Composable
internal fun LazyItemScope.EditMenuItemRow(
    row: EditMenuItemsRow,
    position: Int,
    dragState: CustomizeMenuDragState<CustomizeMenuItems>,
    itemSpacing: Dp,
    actions: EditMenuItemsActions,
    isHighlighted: Boolean,
    expansionPart: ExpansionPart?,
    expansions: ExpansionAnimations,
    modifier: Modifier = Modifier,
) {
    val interactionState = dragState.interactionState
    val isDragged by
        remember(interactionState, row.key) { derivedStateOf { interactionState.draggedItem.key == row.key } }
    val rowSpacing =
        if (row is EditMenuItemsRow.Item && row.parentId != null) AcornTheme.layout.space.static100 else itemSpacing

    InteractableDragItemContainer(
        state = interactionState,
        key = row.key,
        position = position,
        modifier =
            modifier
                .then(if (row.parentId != null) Modifier.revealed(expansionPart, expansions) else Modifier)
                .drawnOnlyInView(row.key, dragState)
                .dragPlacement(key = row.key, isDragged = isDragged, dragState = dragState, itemSpacing = rowSpacing),
        enteringItemKey = RowsAnimatingKey.takeIf { expansions.isAnimating },
    ) {
        when (row) {
            is EditMenuItemsRow.Item ->
                ItemRow(
                    row = row,
                    actions = actions,
                    dragState = dragState,
                    dragKey = row.key.takeIf { row.isDraggable || row.isCollapsing },
                    dragEnabled = !expansions.isAnimating,
                    isDragged = isDragged,
                    isHighlighted = isHighlighted,
                    itemSpacing = rowSpacing,
                    expansionPart = expansionPart.takeIf { row.parentId == null },
                    expansions = expansions,
                )
            is EditMenuItemsRow.SubItemsEnd ->
                RowFrame(
                    isSubItem = false,
                    dragState = dragState,
                    dragKey = null,
                    modifier = Modifier.padding(top = itemSpacing),
                ) {
                    SubItemsDivider()
                }
        }
    }
}

@Suppress("LongParameterList")
@Composable
private fun ItemRow(
    row: EditMenuItemsRow.Item,
    actions: EditMenuItemsActions,
    dragState: CustomizeMenuDragState<*>,
    dragKey: Any?,
    dragEnabled: Boolean,
    isDragged: Boolean,
    isHighlighted: Boolean,
    itemSpacing: Dp,
    expansionPart: ExpansionPart?,
    expansions: ExpansionAnimations,
) {
    val item = row.item.item ?: return
    val pillModifier =
        Modifier.then(if (row.isHidden && !isHighlighted) Modifier.hiddenBorder() else Modifier)
            .alpha(if (row.isHidden) DISABLED_ALPHA else 1f)
            .clip(MaterialTheme.shapes.extraLarge)

    RowFrame(
        isSubItem = row.parentId != null,
        dragState = dragState,
        dragKey = dragKey,
        modifier = Modifier.alpha(if (isDragged) DRAGGED_GROUP_ALPHA else 1f).padding(top = itemSpacing),
        semantics = Modifier.editMenuItemSemantics(row, item, actions),
        isHighlighted = isHighlighted,
        isHidden = row.isHidden,
        dragEnabled = dragEnabled,
        onDragHandleLongPress = { actions.onShowActions(row.item.id) },
    ) {
        CustomizedGroupTheme(containerColor = rowContainerColor(row.isHidden, isHighlighted)) {
            if (item is ExpandableMenuItem) {
                ExpandableItemPill(
                    row = row,
                    item = item,
                    onExpansionToggle = actions.onExpansionToggle,
                    dragState = dragState,
                    itemSpacing = itemSpacing,
                    expansionPart = expansionPart,
                    expansions = expansions,
                    modifier = pillModifier,
                )
            } else {
                ItemPill(item, pillModifier)
            }
        }
    }
}

@Composable
private fun rowContainerColor(isHidden: Boolean, isHighlighted: Boolean): Color? =
    when {
        isHidden -> Color.Transparent
        isHighlighted -> MaterialTheme.colorScheme.surfaceContainerSelected
        else -> null
    }

@Suppress("LongParameterList")
@Composable
private fun ExpandableItemPill(
    row: EditMenuItemsRow.Item,
    item: ExpandableMenuItem,
    onExpansionToggle: (itemId: String) -> Unit,
    dragState: CustomizeMenuDragState<*>,
    itemSpacing: Dp,
    expansionPart: ExpansionPart?,
    expansions: ExpansionAnimations,
    modifier: Modifier,
) {
    Column {
        if (row.isExpanded || row.isCollapsing) {
            Column(modifier = Modifier.revealed(expansionPart, expansions)) {
                SubItemsDivider()
                Spacer(Modifier.height(itemSpacing))
            }
        }
        ExpandableMenuItemHeader(
            title = item.title,
            isExpanded = row.isExpanded,
            onClick = {
                if (dragState.interactionState.draggedItem.key != row.key) onExpansionToggle(row.item.id)
            },
            modifier = modifier,
            contentDescription = item.contentDescription,
            summary = item.summary,
            icon = item.icon,
            badge = item.badge,
            actionButtonText = item.actionButtonText,
            state = MenuItemState.DEFAULT,
        )
    }
}

@Composable
private fun ItemPill(item: MenuItem, modifier: Modifier) {
    MenuListItem(
        title = item.title,
        modifier = modifier,
        onClickEvent = null,
        onInteraction = {},
        contentDescription = item.contentDescription,
        summary = item.summary,
        icon = item.icon,
        badge = item.badge,
        state = item.state,
    )
}

/**
 * Lay out the content of a row with the handle to drag it by, or the space for it, at its end, for the rows to line up.
 *
 * @param isSubItem Whether the row is of a sub-item, which starts further in.
 * @param dragState State of dragging the items.
 * @param dragKey Key of the list item to drag, or `null` for a row which is not dragged and has only the space of the
 *   handle.
 * @param modifier The [Modifier] to be applied to the row.
 * @param semantics The [Modifier] making the row, with its content and handle, a node for accessibility services.
 * @param isHighlighted Whether to highlight the row, as the one the open actions sheet acts on.
 * @param isHidden Whether the row is of a hidden item.
 * @param dragEnabled Whether drag gestures and the drag handle long press are enabled.
 * @param onDragHandleLongPress Called when the user long presses the drag handle without moving.
 * @param content The content of the row.
 */
@Composable
private fun RowFrame(
    isSubItem: Boolean,
    dragState: CustomizeMenuDragState<*>,
    dragKey: Any?,
    modifier: Modifier,
    semantics: Modifier = Modifier,
    isHighlighted: Boolean = false,
    isHidden: Boolean = false,
    dragEnabled: Boolean = true,
    onDragHandleLongPress: () -> Unit = {},
    content: @Composable () -> Unit,
) {
    val haptic = LocalHapticFeedback.current
    val currentOnDragHandleLongPress by rememberUpdatedState(onDragHandleLongPress)

    Row(
        modifier =
            modifier
                .padding(
                    start = AcornTheme.layout.space.static200 * if (isSubItem) 2 else 1,
                    end = AcornTheme.layout.space.static25,
                )
                .then(semantics),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier =
                Modifier.weight(1f)
                    .then(
                        if (dragEnabled && dragKey != null) {
                            Modifier.dragAfterLongPress(dragState.interactionState, dragState.listState, dragKey)
                        } else {
                            Modifier
                        }
                    )
                    .highlight(isHighlighted, isHidden, MaterialTheme.shapes.extraLarge),
            propagateMinConstraints = true,
        ) {
            content()
        }
        if (dragKey == null) {
            Spacer(Modifier.width(AcornTheme.layout.space.static600))
        } else {
            CustomizeMenuDragIndicator(
                modifier =
                    if (dragEnabled) {
                        Modifier.dragOnVerticalMove(dragState.interactionState, dragState.listState, dragKey) {
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            currentOnDragHandleLongPress()
                        }
                    } else {
                        Modifier
                    }
            )
        }
    }
}

@Composable
private fun SubItemsDivider() {
    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
}
