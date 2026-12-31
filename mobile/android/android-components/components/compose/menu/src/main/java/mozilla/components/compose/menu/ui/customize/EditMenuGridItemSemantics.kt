/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import mozilla.components.compose.menu.R
import mozilla.components.compose.menu.data.MenuItem
import mozilla.components.compose.menu.ui.utils.accessibilityFocusTarget

/**
 * Make an item of a menu section shown as a grid a single node for accessibility services, reading its name, that it is
 * hidden if so, and its position among the shown or the hidden items, with the custom actions moving, hiding or showing
 * it. Its icon and title are not separate nodes, and the dimmed content of a hidden item is not read as disabled.
 *
 * @param row The row of the item.
 * @param item The item the row shows.
 * @param items The items of the section.
 * @param isRtl Whether the items are laid out from right to left.
 * @param isAccessibilityFocusTarget Whether to mark the item as the one to give the accessibility focus to.
 * @param onMove Called with the id of the item, the items as moved by an action and what to tell the user.
 * @param onRejected Called with the id of the item when the user tries to hide it but it cannot be hidden.
 */
@Composable
internal fun Modifier.editMenuGridItemSemantics(
    row: EditMenuItemsRow.Item,
    item: MenuItem,
    items: CustomizeMenuItems,
    isRtl: Boolean,
    isAccessibilityFocusTarget: Boolean,
    onMove: (itemId: String, moved: CustomizeMenuItems, announcement: String) -> Unit,
    onRejected: (itemId: String) -> Unit,
): Modifier {
    val name = item.a11yName()
    val position = items.shownPositionOf(row.key)
    val description =
        if (position == null) {
            stringResource(
                R.string.mozac_menu_customize_hidden_item,
                name,
                items.hiddenKeys.indexOf(row.key) + 1,
                items.hiddenKeys.size,
            )
        } else {
            stringResource(
                R.string.mozac_menu_customize_shown_item,
                name,
                position,
                items.shownWithSubItemsCount,
            )
        }
    val customActions =
        editMenuGridItemActions(row, name, items, isRtl).mapNotNull { entry ->
            entry.result?.let { action ->
                CustomAccessibilityAction(entry.label) {
                    if (action.isRefused) {
                        onRejected(row.item.id)
                    } else {
                        onMove(row.item.id, action.result, entry.announcement)
                    }
                    true
                }
            }
        }

    return clearAndSetSemantics {
        contentDescription = description
        this.customActions = customActions
        if (isAccessibilityFocusTarget) accessibilityFocusTarget()
    }
}
