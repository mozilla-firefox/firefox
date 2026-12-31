/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.store

/** How the user moved, hid or showed again a section or an item while customizing the menu. */
enum class MenuMoveMethod {
    /** By dragging it. */
    DRAG,

    /** With an action of the bottom sheet shown after a long press on it or on its drag handle. */
    ACTIONS_SHEET,

    /** With a custom action offered to accessibility services, like TalkBack. */
    ACCESSIBILITY_ACTION,
}
