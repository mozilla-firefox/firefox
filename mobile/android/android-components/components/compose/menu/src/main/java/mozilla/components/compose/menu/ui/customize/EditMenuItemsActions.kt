/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import mozilla.components.compose.menu.store.MenuMoveMethod

/**
 * What the rows of the screen customizing the items of a menu section do when the user interacts with them, for
 * accessibility services or by touch.
 *
 * @property items The items of the screen.
 * @property onExpansionToggle Called with the id of an expandable item when the user expands or collapses it.
 * @property onMove Called with the id of an item, the items as moved by one of its actions, what to tell the user about
 *   the move and how the user made it, to save it.
 * @property onRejected Called with the id of an item when the user ran Hide on an item which cannot be hidden, the last
 *   shown or a required one.
 * @property onShowActions Called with the id of an item when the user long presses its drag handle, to show its
 *   actions.
 * @property announce Called with what to tell the user, politely, once a custom action was done.
 */
internal class EditMenuItemsActions(
    val items: CustomizeMenuItems,
    val onExpansionToggle: (itemId: String) -> Unit,
    val onMove: (itemId: String, moved: CustomizeMenuItems, announcement: String, method: MenuMoveMethod) -> Unit,
    val onRejected: (itemId: String) -> Unit,
    val onShowActions: (itemId: String) -> Unit,
    val announce: (announcement: String) -> Unit,
)
