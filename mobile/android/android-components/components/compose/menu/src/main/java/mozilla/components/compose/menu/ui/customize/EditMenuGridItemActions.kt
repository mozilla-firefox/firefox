/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import mozilla.components.compose.menu.R

/**
 * The actions of the item with [key] of a menu section shown as a grid, in the order they are offered in. None if the
 * item has no row. The result of an action the item cannot do now is these items, and hiding an item which cannot be
 * hidden is marked [EditMenuItemAction.isRefused].
 *
 * @param key Id of the item.
 * @param isRtl Whether the items are laid out from right to left.
 */
internal fun CustomizeMenuItems.gridActionsOf(key: Any, isRtl: Boolean): List<EditMenuItemAction> =
    when {
        isShownKey(key) -> {
            val before = moveUp(key) ?: this
            val after = moveDown(key) ?: this
            val hideTarget =
                hiddenRows.lastOrNull()?.let { CustomizeMenuDropTarget.NextTo(it.key, placeAfter = true) }
                    ?: CustomizeMenuDropTarget.EmptyHiddenArea
            listOf(
                EditMenuItemAction(EditMenuItemAction.Kind.MOVE_LEFT, if (isRtl) after else before),
                EditMenuItemAction(EditMenuItemAction.Kind.MOVE_RIGHT, if (isRtl) before else after),
                EditMenuItemAction(
                    kind = EditMenuItemAction.Kind.HIDE,
                    result = drop(key, hideTarget),
                    isRefused = cannotBeHidden(key),
                ),
            )
        }
        key in hiddenKeys -> listOf(EditMenuItemAction(EditMenuItemAction.Kind.UNHIDE, moveToShown(key) ?: this))
        else -> emptyList()
    }

/**
 * The actions moving, hiding or showing the item of [row] in a menu section shown as a grid, in the order the sheet
 * opened by a long press on it lists them in, with `null` [CustomizeMenuAction.result] for the ones the item cannot do
 * now. Refused actions keep their [EditMenuItemAction] result, for accessibility services to still offer them and tell
 * the user why they did not run.
 *
 * @param row The row of the item.
 * @param name Name of the item.
 * @param items The items of the section.
 * @param isRtl Whether the items are laid out from right to left.
 */
@Composable
internal fun editMenuGridItemActions(
    row: EditMenuItemsRow.Item,
    name: String,
    items: CustomizeMenuItems,
    isRtl: Boolean,
): List<CustomizeMenuAction<EditMenuItemAction>> =
    items.gridActionsOf(row.key, isRtl).map { action ->
        CustomizeMenuAction(
            label = actionLabel(action.kind, targetName = ""),
            icon = actionIcon(action.kind),
            result = action.takeIf { it.isRefused || it.result != items },
            announcement = gridActionAnnouncement(row, name, action),
        )
    }

@Composable
private fun gridActionAnnouncement(row: EditMenuItemsRow.Item, name: String, action: EditMenuItemAction): String =
    when (action.kind) {
        EditMenuItemAction.Kind.HIDE -> stringResource(R.string.mozac_menu_customize_item_hidden, name)
        EditMenuItemAction.Kind.UNHIDE -> stringResource(R.string.mozac_menu_customize_item_shown, name)
        else ->
            stringResource(
                R.string.mozac_menu_customize_item_moved,
                name,
                checkNotNull(action.result.shownPositionOf(row.key)),
                action.result.shownWithSubItemsCount,
            )
    }
