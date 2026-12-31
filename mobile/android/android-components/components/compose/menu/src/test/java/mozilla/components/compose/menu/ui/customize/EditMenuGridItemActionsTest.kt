/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import mozilla.components.compose.base.text.Text
import mozilla.components.compose.menu.data.CustomizableMenuItem
import mozilla.components.compose.menu.data.MenuItemTitle
import mozilla.components.compose.menu.data.StandardMenuItem
import mozilla.components.compose.menu.ui.customize.EditMenuItemAction.Kind.HIDE
import mozilla.components.compose.menu.ui.customize.EditMenuItemAction.Kind.MOVE_LEFT
import mozilla.components.compose.menu.ui.customize.EditMenuItemAction.Kind.MOVE_RIGHT
import mozilla.components.compose.menu.ui.customize.EditMenuItemAction.Kind.UNHIDE
import org.junit.Assert.assertEquals
import org.junit.Test

class EditMenuGridItemActionsTest {
    @Test
    fun `GIVEN a shown item with others on both sides THEN it can be moved left, moved right or hidden last`() {
        val items = items(shown = listOf("A", "B", "C"), hidden = listOf("D"))

        assertEquals(
            listOf(
                EditMenuItemAction(MOVE_LEFT, items(shown = listOf("B", "A", "C"), hidden = listOf("D"))),
                EditMenuItemAction(MOVE_RIGHT, items(shown = listOf("A", "C", "B"), hidden = listOf("D"))),
                EditMenuItemAction(HIDE, items(shown = listOf("A", "C"), hidden = listOf("D", "B"))),
            ),
            items.gridActionsOf("B", isRtl = false),
        )
    }

    @Test
    fun `GIVEN a right-to-left layout THEN moving left moves the item after the next one AND moving right before the previous one`() {
        val items = items(shown = listOf("A", "B", "C"))

        val actions = items.gridActionsOf("B", isRtl = true).associate { it.kind to it.result }

        assertEquals(items(shown = listOf("A", "C", "B")), actions[MOVE_LEFT])
        assertEquals(items(shown = listOf("B", "A", "C")), actions[MOVE_RIGHT])
    }

    @Test
    fun `GIVEN the first or the last shown item THEN moving it further out changes nothing`() {
        val items = items(shown = listOf("A", "B"))

        val firstActions = items.gridActionsOf("A", isRtl = false).associate { it.kind to it.result }
        val lastActions = items.gridActionsOf("B", isRtl = false).associate { it.kind to it.result }

        assertEquals(items, firstActions[MOVE_LEFT])
        assertEquals(items(shown = listOf("B", "A")), firstActions[MOVE_RIGHT])
        assertEquals(items(shown = listOf("B", "A")), lastActions[MOVE_LEFT])
        assertEquals(items, lastActions[MOVE_RIGHT])
    }

    @Test
    fun `GIVEN no hidden items WHEN hiding an item THEN it is the only hidden one`() {
        val items = items(shown = listOf("A", "B"))

        val hide = items.gridActionsOf("A", isRtl = false).single { it.kind == HIDE }

        assertEquals(EditMenuItemAction(HIDE, items(shown = listOf("B"), hidden = listOf("A"))), hide)
    }

    @Test
    fun `GIVEN the only shown item THEN hiding it is refused and changes nothing`() {
        val items = items(shown = listOf("A"), hidden = listOf("B"))

        val hide = items.gridActionsOf("A", isRtl = false).single { it.kind == HIDE }

        assertEquals(EditMenuItemAction(HIDE, items, isRefused = true), hide)
    }

    @Test
    fun `GIVEN a hidden item THEN it can only be shown again, last`() {
        val items = items(shown = listOf("A", "B"), hidden = listOf("C", "D"))

        assertEquals(
            listOf(EditMenuItemAction(UNHIDE, items(shown = listOf("A", "B", "C"), hidden = listOf("D")))),
            items.gridActionsOf("C", isRtl = false),
        )
    }

    @Test
    fun `GIVEN an item which is not there THEN it has no actions`() {
        assertEquals(
            emptyList<EditMenuItemAction>(),
            items(shown = listOf("A")).gridActionsOf("Unknown", isRtl = false),
        )
    }

    private fun items(shown: List<String>, hidden: List<String> = emptyList()) =
        CustomizeMenuItems(
            shown = shown.map { item(it) },
            hidden = hidden.map { item(it) },
            expandedIds = emptySet(),
        )

    private fun item(title: String) =
        CustomizableMenuItem(id = title, item = StandardMenuItem(title = MenuItemTitle(Text.String(title))))
}
