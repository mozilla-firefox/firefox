/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import mozilla.components.compose.base.text.Text
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.menu.R
import mozilla.components.compose.menu.data.CustomizableMenuItem
import mozilla.components.compose.menu.data.MenuItemTitle
import mozilla.components.compose.menu.data.StandardMenuItem
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.AttemptedEmptySection
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.ItemActionsShown
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.ItemsChanged
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.Update
import mozilla.components.compose.menu.store.CustomizableMenuItemsState
import mozilla.components.compose.menu.store.CustomizableMenuItemsStore
import mozilla.components.compose.menu.store.MenuMoveMethod
import mozilla.components.compose.menu.ui.MenuItemIconRes
import mozilla.components.lib.state.Middleware
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
class EditMenuGridItemsDragTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val actions = mutableListOf<CustomizableMenuItemsAction>()
    private val hapticFeedback = RecordingHapticFeedback()
    private val hiddenItemsTitle = testContext.getString(R.string.mozac_menu_customize_hidden_items)
    private val dragToHide = testContext.getString(R.string.mozac_menu_customize_drag_items_to_hide)

    @Test
    fun `WHEN the first item is dragged right between the last two THEN it is shown there`() {
        val store = setContent(shown = listOf("A", "B", "C", "D"))

        pickUp("A")
        moveTo { between("C", "D") }
        release()

        assertEquals(listOf("B", "C", "A", "D"), store.shownIds())
        assertEquals(
            ItemsChanged(
                items = store.state.items,
                hiddenItems = emptyList(),
                movedItemId = "A",
                method = MenuMoveMethod.DRAG,
            ),
            actions.filterIsInstance<ItemsChanged>().single(),
        )
        assertTrue(actions.none { it is ItemActionsShown })
    }

    @Test
    fun `WHEN the last item is dragged left between the first two THEN it is shown there`() {
        val store = setContent(shown = listOf("A", "B", "C", "D"))

        pickUp("D")
        moveTo { between("A", "B") }
        release()

        assertEquals(listOf("A", "D", "B", "C"), store.shownIds())
    }

    @Test
    fun `GIVEN an item without an icon WHEN another one is moved THEN the store still has all items as they were`() {
        val store = setContent(shown = listOf("A", "No icon", "B"), withoutIcon = setOf("No icon"))
        val before = store.state.items

        pickUp("A")
        moveTo { Offset(rootBounds().right, boundsOf("B").center.y) }
        release()

        assertEquals(listOf("B", "No icon", "A"), store.shownIds())
        assertEquals(before.toSet(), store.state.items.toSet())
    }

    @Test
    fun `WHEN an item is dragged away and brought back THEN nothing is saved`() {
        val store = setContent(shown = listOf("A", "B", "C", "D"))

        pickUp("B")
        moveTo { between("C", "D") }
        moveTo { between("A", "C") }
        release()

        assertEquals(listOf("A", "B", "C", "D"), store.shownIds())
        assertTrue(actions.none { it is ItemsChanged })
    }

    @Test
    fun `WHEN an item is dragged past either end THEN it is shown first or last`() {
        val store = setContent(shown = listOf("A", "B", "C", "D"))

        pickUp("B")
        moveTo { Offset(boundsOf("A").left, boundsOf("A").center.y) }
        release()

        assertEquals(listOf("B", "A", "C", "D"), store.shownIds())

        pickUp("B")
        moveTo { Offset(rootBounds().right, boundsOf("D").center.y) }
        release()

        assertEquals(listOf("A", "C", "D", "B"), store.shownIds())
    }

    @Test
    fun `WHILE an item is dragged over its own place THEN the others keep their width with the free space at the end AND the bar is there with the spacing on both sides`() {
        setContent(shown = listOf("A", "B", "C", "D"))
        val width = boundsOf("A").width
        val rowEnd = boundsOf("D").right

        pickUp("B")

        pillOf("B").assertDoesNotExist()
        listOf("A", "C", "D").forEach { assertEquals(width, boundsOf(it).width) }
        assertBarIsBetween(boundsOf("A"), boundsOf("C"))
        assertEquals(boundsOf("C").right + spacing, boundsOf("D").left, 1f)
        assertTrue(boundsOf("D").right < rowEnd)
    }

    @Test
    fun `WHEN an item is picked up THEN the ones after it glide closed`() {
        setContent(shown = listOf("A", "B", "C", "D"))
        val before = boundsOf("C").left
        val start = boundsOf("B").center
        composeTestRule.mainClock.autoAdvance = false

        composeTestRule.onRoot().performTouchInput {
            down(start)
            moveBy(Offset(0f, viewConfiguration.touchSlop * 1.5f))
        }
        val lefts = framesUntilSettled { boundsOf("C").left }

        assertGlides(before, lefts)
        assertBarIsBetween(boundsOf("A"), boundsOf("C"))
    }

    @Test
    fun `WHEN the bar moves to another place THEN the item between glides aside`() {
        setContent(shown = listOf("A", "B", "C", "D"))
        pickUp("A")
        assertDrawnOver(composeTestRule.onNodeWithTag(EDIT_GRID_DROP_BAR_TAG), pillOf("D"))
        val before = boundsOf("B").left
        val to = between("B", "C")
        composeTestRule.mainClock.autoAdvance = false

        composeTestRule.onRoot().performTouchInput { moveTo(to) }
        val lefts = framesUntilSettled { boundsOf("B").left }

        assertGlides(before, lefts)
        assertBarIsBetween(boundsOf("B"), boundsOf("C"))
    }

    @Test
    fun `WHILE the others glide THEN the place the item is dropped at does not change`() {
        val store = setContent(shown = listOf("A", "B", "C", "D"))
        pickUp("A")
        val barBefore = boundsOfTag(EDIT_GRID_DROP_BAR_TAG).left
        val to = Offset(boundsOf("B").center.x + 1, boundsOf("B").center.y)
        composeTestRule.mainClock.autoAdvance = false
        val hapticsBefore = hapticFeedback.performed.size

        composeTestRule.onRoot().performTouchInput { moveTo(to) }
        val barLefts = framesUntilSettled { boundsOfTag(EDIT_GRID_DROP_BAR_TAG).left }

        assertGlides(barBefore, barLefts)
        assertBarIsBetween(boundsOf("B"), boundsOf("C"))
        assertEquals(hapticsBefore + 1, hapticFeedback.performed.size)

        composeTestRule.mainClock.autoAdvance = true
        release()
        assertEquals(listOf("B", "A", "C", "D"), store.shownIds())
    }

    @Test
    fun `WHILE an item is dragged THEN its copy is as tall as it was when picked up`() {
        setContent(shown = listOf("A", "B", "C", "D"))
        val height = boundsOf("B").height

        pickUp("B")
        moveTo { between("C", "D") }

        assertEquals(height, boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG).height)
    }

    @Test
    fun `WHEN an item is pressed THEN there is no bar until the finger moves AND then it is between the items the dragged one would be dropped between`() {
        setContent(shown = listOf("A", "B", "C", "D"))
        val start = boundsOf("A").center

        composeTestRule.onRoot().performTouchInput { down(start) }
        composeTestRule.waitForIdle()

        composeTestRule.onNodeWithTag(EDIT_GRID_DROP_BAR_TAG).assertDoesNotExist()

        composeTestRule.onRoot().performTouchInput { moveBy(Offset(0f, viewConfiguration.touchSlop * 2)) }
        composeTestRule.waitForIdle()
        moveTo { between("C", "D") }

        val barBounds = boundsOfTag(EDIT_GRID_DROP_BAR_TAG)
        assertBarIsBetween(boundsOf("C"), boundsOf("D"))
        assertEquals(boundsOf("C").top, barBounds.top)
        assertEquals(boundsOf("C").height, barBounds.height)
        release()
        composeTestRule.onNodeWithTag(EDIT_GRID_DROP_BAR_TAG).assertDoesNotExist()
    }

    @Test
    fun `WHEN an item is let go THEN the copy and the bar are gone in the next frame AND it glides to its new place AND all are in the new order and equally wide`() {
        setContent(shown = listOf("A", "B", "C", "D"))
        pickUp("A")
        moveTo { between("C", "D") + Offset(20f, 0f) }
        val letGoAt = boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG).left
        composeTestRule.mainClock.autoAdvance = false

        composeTestRule.onRoot().performTouchInput { up() }
        advanceFramesUntil { !isShown(EDIT_GRID_DRAGGED_PILL_TAG) }

        composeTestRule.onNodeWithTag(EDIT_GRID_DROP_BAR_TAG).assertDoesNotExist()
        assertDrawnOver(pillOf("A"), pillOf("D"))
        assertGlides(letGoAt, listOf(boundsOf("A").left) + framesUntilSettled { boundsOf("A").left })

        val bounds = listOf("B", "C", "A", "D").map { boundsOf(it) }
        assertEquals(bounds.sortedBy { it.left }, bounds)
        assertTrue(bounds.all { it.width == bounds.first().width })
    }

    @Test
    fun `WHEN an item is let go where it was THEN it glides back and nothing is saved`() {
        setContent(shown = listOf("A", "B", "C", "D"))
        val place = boundsOf("B").left

        pickUp("B")
        moveTo { Offset(boundsOf("A").center.x + 30, boundsOf("A").center.y) }
        val letGoAt = boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG).left
        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.onRoot().performTouchInput { up() }
        advanceFramesUntil { !isShown(EDIT_GRID_DRAGGED_PILL_TAG) }

        assertGlides(letGoAt, listOf(boundsOf("B").left) + framesUntilSettled { boundsOf("B").left })
        assertEquals(place, boundsOf("B").left)
        assertTrue(actions.none { it is ItemsChanged })
    }

    @Test
    fun `GIVEN an item gliding to its place WHEN it is pressed and moved THEN it is dragged at once`() {
        setContent(shown = listOf("A", "B", "C", "D"))
        pickUp("A")
        moveTo { boundsOf("D").center }
        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.onRoot().performTouchInput { up() }
        advanceFramesUntil { !isShown(EDIT_GRID_DRAGGED_PILL_TAG) }
        val letGoAt = boundsOf("A").left
        repeat(MAX_FRAMES) { composeTestRule.mainClock.advanceTimeByFrame() }
        val pressed = boundsOf("A")
        assertNotEquals(letGoAt, pressed.left)

        var finger = pressed.center
        composeTestRule.onRoot().performTouchInput {
            down(finger)
            finger += Offset(-viewConfiguration.touchSlop * 1.5f, 0f)
            moveTo(finger)
        }
        advanceFramesUntil { isShown(EDIT_GRID_DRAGGED_PILL_TAG) }
        composeTestRule.mainClock.advanceTimeByFrame()
        val pickedUp = boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG)
        assertTrue(finger in pickedUp)

        composeTestRule.onRoot().performTouchInput { moveBy(Offset(-50f, 0f)) }
        val lefts = framesUntilSettled { boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG).left }
        assertTrue("$lefts", lefts.all { it == pickedUp.left - 50 })
    }

    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun `GIVEN titles are not shown WHEN an item was dropped and is at its place THEN the items are 48dp tall`() {
        setContent(shown = listOf("A", "B", "C", "D"))

        pickUp("A")
        moveTo { between("C", "D") }
        release()

        listOf("A", "B", "C", "D").forEach { pillOf(it).assertHeightIsEqualTo(48.dp) }
    }

    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun `GIVEN titles are shown WHEN an item was dropped and is at its place THEN the items are 68dp tall`() {
        setContent(shown = listOf("A", "B", "C", "D"), showTitles = true)
        val start = boundsOf("A").center
        val end = boundsOf("C").centerRight

        composeTestRule.onRoot().performTouchInput {
            down(start)
            moveTo(end)
        }
        composeTestRule.waitForIdle()
        release()

        assertEquals("A", actions.filterIsInstance<ItemsChanged>().single().movedItemId)
        listOf("A", "B", "C", "D").forEach { pillOf(it).assertHeightIsEqualTo(68.dp) }
    }

    @Test
    fun `WHILE an item is dragged THEN the screen cannot be scrolled AND it can be again after a drop and after a cancelled touch`() {
        setContent(shown = listOf("A", "B", "C", "D"), height = 200.dp)
        composeTestRule.onNode(hasScrollAction()).assertExists()

        pickUp("A")
        composeTestRule.onNode(hasScrollAction()).assertDoesNotExist()
        release()
        composeTestRule.onNode(hasScrollAction()).assertExists()

        pickUp("A")
        composeTestRule.onNode(hasScrollAction()).assertDoesNotExist()
        composeTestRule.onRoot().performTouchInput { cancel() }
        composeTestRule.waitForIdle()
        composeTestRule.onNode(hasScrollAction()).assertExists()
    }

    @Test
    fun `WHEN the touch is cancelled while an item is dragged THEN it glides back and nothing is saved`() {
        val store = setContent(shown = listOf("A", "B", "C", "D"))
        val place = boundsOf("A").left

        pickUp("A")
        moveTo { between("C", "D") }
        val leftAt = boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG).left
        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.onRoot().performTouchInput { cancel() }
        advanceFramesUntil { !isShown(EDIT_GRID_DRAGGED_PILL_TAG) }

        assertGlides(leftAt, listOf(boundsOf("A").left) + framesUntilSettled { boundsOf("A").left })
        assertEquals(place, boundsOf("A").left)
        assertEquals(listOf("A", "B", "C", "D"), store.shownIds())
        assertTrue(actions.none { it is ItemsChanged })
    }

    @Test
    fun `WHEN an item is moved vertically first THEN it is dragged and the screen does not scroll`() {
        setContent(shown = listOf("A", "B", "C", "D"), height = 200.dp)

        pickUp("A", by = { Offset(0f, -viewConfiguration.touchSlop * 3) })

        composeTestRule.onNodeWithTag(EDIT_GRID_DRAGGED_PILL_TAG).assertExists()
        assertEquals(0f, scrolledByValue())
    }

    @Test
    fun `WHILE an item is dragged WHEN a second finger drags another one THEN only the first is moved`() {
        val store = setContent(shown = listOf("A", "B", "C", "D"))
        pickUp("A")
        val secondStart = boundsOf("D").center
        val secondEnd = boundsOf("B").center

        composeTestRule.onRoot().performTouchInput {
            down(1, secondStart)
            moveTo(1, secondEnd)
            up(1)
        }
        composeTestRule.waitForIdle()

        listOf("B", "C", "D").forEach { pillOf(it).assertExists() }
        moveTo { between("C", "D") }
        release()
        assertEquals(listOf("B", "C", "A", "D"), store.shownIds())
        assertEquals("A", actions.filterIsInstance<ItemsChanged>().single().movedItemId)
    }

    @Test
    fun `WHEN the first finger is lifted while a second one is down THEN the item is dropped where the first was and the second moves nothing`() {
        val store = setContent(shown = listOf("A", "B", "C", "D"))
        pickUp("A")
        moveTo { between("C", "D") }
        val secondStart = boundsOf("B").center
        val secondEnd = rootBounds().centerRight

        composeTestRule.onRoot().performTouchInput {
            down(1, secondStart)
            up(0)
        }
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithTag(EDIT_GRID_DRAGGED_PILL_TAG).assertDoesNotExist()
        composeTestRule.onRoot().performTouchInput {
            moveTo(1, secondEnd)
            up(1)
        }
        composeTestRule.waitForIdle()

        assertEquals(listOf("B", "C", "A", "D"), store.shownIds())
        assertEquals(1, actions.count { it is ItemsChanged })
    }

    @Test
    fun `WHEN an item is let go a frame after it was picked up THEN it is dropped where the bar shows`() {
        val store = setContent(shown = listOf("A", "B", "C", "D"))
        val start = boundsOf("B").center
        val move: TouchInjectionScope.() -> Unit = {
            down(start)
            moveBy(Offset(viewConfiguration.touchSlop + 1, 0f))
        }

        composeTestRule.onRoot().performTouchInput(move)
        composeTestRule.waitForIdle()
        val barCenter = boundsOfTag(EDIT_GRID_DROP_BAR_TAG).center.x
        val expected =
            (listOf("A", "C", "D").map { it to boundsOf(it).center.x } + ("B" to barCenter))
                .sortedBy { it.second }
                .map { it.first }
        composeTestRule.onRoot().performTouchInput { cancel() }
        composeTestRule.waitForIdle()

        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.onRoot().performTouchInput(move)
        advanceFramesUntil { isShown(EDIT_GRID_DRAGGED_PILL_TAG) }
        composeTestRule.onRoot().performTouchInput { up() }
        advanceFramesUntil { !isShown(EDIT_GRID_DRAGGED_PILL_TAG) }

        assertEquals(expected, store.shownIds())
    }

    @Test
    fun `WHEN items are dragged one after another AND after the items were updated THEN each one is dropped`() {
        val store = setContent(shown = listOf("A", "B", "C", "D"))

        pickUp("A")
        moveTo { between("C", "D") }
        release()
        pickUp("A")
        moveTo { between("B", "C") }
        release()

        assertEquals(listOf("B", "A", "C", "D"), store.shownIds())

        store.dispatch(Update(items = listOf("D", "C", "B", "A").map { item(it) }, hiddenItems = emptyList()))
        composeTestRule.waitForIdle()
        pickUp("D")
        moveTo { between("B", "A") }
        release()

        assertEquals(listOf("C", "B", "D", "A"), store.shownIds())
    }

    @Test
    fun `WHILE an item is dragged THEN the user feels the bar appearing and moving to another place but not the finger moving without moving the bar`() {
        setContent(shown = listOf("A", "B", "C", "D"))

        pickUp("A")
        moveTo { boundsOf("B").centerLeft }
        val afterPickUp = hapticFeedback.performed.size
        assertEquals(listOf(HapticFeedbackType.LongPress), hapticFeedback.performed.distinct())

        moveTo { boundsOf("B").centerLeft + Offset(4f, 4f) }
        assertEquals(afterPickUp, hapticFeedback.performed.size)

        moveTo { between("B", "C") }
        assertEquals(afterPickUp + 1, hapticFeedback.performed.size)

        release()
        assertEquals(afterPickUp + 1, hapticFeedback.performed.size)
    }

    @Test
    fun `GIVEN a right-to-left layout WHEN the first item is dragged left past the next one THEN it is shown after it`() {
        val store = setContent(shown = listOf("A", "B", "C", "D"), layoutDirection = LayoutDirection.Rtl)
        assertTrue(boundsOf("A").left > boundsOf("B").right)

        pickUp("A")
        moveTo { between("C", "B") }
        release()

        assertEquals(listOf("B", "A", "C", "D"), store.shownIds())
    }

    @Test
    fun `WHILE an item is dragged past either end THEN the bar is left of the first item or right of the last one`() {
        setContent(shown = listOf("A", "B", "C", "D"))

        pickUp("B")
        moveTo { boundsOf("A").centerLeft }
        assertEquals(boundsOf("A").left - spacing, boundsOfTag(EDIT_GRID_DROP_BAR_TAG).right, 1f)

        moveTo { boundsOf("D").centerRight }
        assertEquals(boundsOf("D").right + spacing, boundsOfTag(EDIT_GRID_DROP_BAR_TAG).left, 1f)
    }

    @Test
    fun `GIVEN a right-to-left layout WHILE an item is dragged between two others THEN the bar is there with the spacing on both sides`() {
        setContent(shown = listOf("A", "B", "C", "D"), layoutDirection = LayoutDirection.Rtl)

        pickUp("A")
        moveTo { between("C", "B") }

        assertBarIsBetween(boundsOf("C"), boundsOf("B"))
    }

    @Test
    fun `GIVEN a right-to-left layout WHILE an item is dragged THEN the bar is right of the first item or left of the last one at the ends AND the copy is under the finger`() {
        setContent(shown = listOf("A", "B", "C", "D"), layoutDirection = LayoutDirection.Rtl)

        pickUp("B")
        var finger = boundsOf("A").centerRight
        moveTo { finger }

        assertEquals(boundsOf("A").right + spacing, boundsOfTag(EDIT_GRID_DROP_BAR_TAG).left, 1f)
        assertEquals(finger.x, boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG).center.x, 1f)

        finger = boundsOf("D").centerLeft
        moveTo { finger }

        assertEquals(boundsOf("D").left - spacing, boundsOfTag(EDIT_GRID_DROP_BAR_TAG).right, 1f)
        assertEquals(finger.x, boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG).center.x, 1f)
    }

    @Test
    fun `WHEN a shown item is dragged onto the hidden ones THEN it is hidden last`() {
        val store = setContent(shown = listOf("A", "B", "C"), hidden = listOf("D", "E"))

        pickUp("A")
        moveTo { boundsOf("D").center }
        assertEquals(boundsOf("E").right + spacing, boundsOfTag(EDIT_GRID_DROP_BAR_TAG).left, 1f)
        release()

        assertEquals(listOf("B", "C"), store.shownIds())
        assertEquals(listOf("D", "E", "A"), store.hiddenIds())
        assertEquals("A", actions.filterIsInstance<ItemsChanged>().single().movedItemId)
    }

    @Test
    fun `GIVEN no hidden items WHEN a shown item is dragged into the area to hide items THEN the area is highlighted while it is over it AND it is the only hidden one`() {
        val store = setContent(shown = listOf("A", "B", "C"))

        pickUp("A")
        val areaText = composeTestRule.onNodeWithText(dragToHide)
        val colorBefore = areaText.textColor()
        moveTo { textBoundsOf(dragToHide).center }

        assertNotEquals(colorBefore, areaText.textColor())
        composeTestRule.onNodeWithTag(EDIT_GRID_DROP_BAR_TAG).assertDoesNotExist()

        moveTo { boundsOf("B").center }
        assertEquals(colorBefore, areaText.textColor())

        moveTo { textBoundsOf(dragToHide).center }
        release()

        assertEquals(listOf("B", "C"), store.shownIds())
        assertEquals(listOf("A"), store.hiddenIds())
    }

    @Test
    fun `WHEN a shown item is dragged below the hidden ones THEN nothing is saved`() {
        setContent(shown = listOf("A", "B"), hidden = listOf("C"))

        pickUp("A")
        moveTo { boundsOf("C").let { Offset(it.center.x, it.bottom + it.height) } }

        composeTestRule.onNodeWithTag(EDIT_GRID_DROP_BAR_TAG).assertDoesNotExist()
        release()
        assertTrue(actions.none { it is ItemsChanged })
    }

    @Test
    fun `WHILE a shown item is over the hidden area THEN the other shown ones share the row equally`() {
        setContent(shown = listOf("A", "B", "C"))
        val rowStart = boundsOf("A").left
        val rowEnd = boundsOf("C").right

        pickUp("A")
        moveTo { textBoundsOf(dragToHide).center }

        assertEquals(rowStart, boundsOf("B").left)
        assertEquals(rowEnd, boundsOf("C").right, 1f)
        assertEquals(boundsOf("B").width, boundsOf("C").width, 1f)
    }

    @Test
    fun `WHEN the only shown item is dragged into the area to hide items and back twice THEN the user is told once, the area is not highlighted and nothing is saved`() {
        val store = setContent(shown = listOf("A"))

        pickUp("A")
        val areaText = composeTestRule.onNodeWithText(dragToHide)
        val colorBefore = areaText.textColor()
        repeat(2) {
            moveTo { textBoundsOf(dragToHide).center }
            assertEquals(colorBefore, areaText.textColor())
            moveTo { textBoundsOf(hiddenItemsTitle).topCenter }
        }
        moveTo { textBoundsOf(dragToHide).center }
        release()

        assertEquals(listOf(AttemptedEmptySection("A")), actions.filterIsInstance<AttemptedEmptySection>())
        assertTrue(actions.none { it is ItemsChanged })
        assertEquals(listOf("A"), store.shownIds())
    }

    @Test
    fun `WHEN a hidden item is dragged between two shown ones THEN it is shown there`() {
        val store = setContent(shown = listOf("A", "B"), hidden = listOf("C", "D"))

        pickUp("C")
        moveTo { between("A", "B") }
        release()

        assertEquals(listOf("A", "C", "B"), store.shownIds())
        assertEquals(listOf("D"), store.hiddenIds())
    }

    @Test
    fun `WHILE a hidden item is dragged over the full shown row THEN the bar takes its own space AND the shown items share the rest equally`() {
        setContent(shown = listOf("A", "B", "C"), hidden = listOf("D", "E"))
        val rowWidth = boundsOf("C").right - boundsOf("A").left

        pickUp("D")
        moveTo { between("A", "B") }

        assertBarIsBetween(boundsOf("A"), boundsOf("B"))
        val width = (rowWidth - 3 * spacing - boundsOfTag(EDIT_GRID_DROP_BAR_TAG).width) / 3
        listOf("A", "B", "C").forEach { assertEquals(width, boundsOf(it).width, 1f) }
    }

    @Test
    fun `WHEN a shown item is let go over the hidden ones THEN it glides into the hidden row and ends last there`() {
        val store = setContent(shown = listOf("A", "B", "C"), hidden = listOf("D"))
        pickUp("A")
        moveTo { boundsOf("D").center }
        val letGoAt = boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG)
        composeTestRule.mainClock.autoAdvance = false

        composeTestRule.onRoot().performTouchInput { up() }
        advanceFramesUntil { !isShown(EDIT_GRID_DRAGGED_PILL_TAG) }
        val bounds = listOf(boundsOf("A")) + framesUntilSettled { boundsOf("A") }

        assertGlides(letGoAt.left, bounds.map { it.left })
        assertGlides(letGoAt.width, bounds.map { it.width })
        assertEquals(boundsOf("D").right + spacing, boundsOf("A").left, 1f)
        assertEquals(boundsOf("D").top, boundsOf("A").top)
        assertEquals(boundsOf("D").width, boundsOf("A").width, 1f)
        assertEquals(listOf("D", "A"), store.hiddenIds())
    }

    @Test
    fun `WHEN a hidden item is let go between two shown ones THEN it glides there and the shown ones make room`() {
        val store = setContent(shown = listOf("A", "B"), hidden = listOf("C", "D"))
        pickUp("C")
        moveTo { between("A", "B") + Offset(20f, 0f) }
        val letGoAt = boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG).left
        val nextBefore = boundsOf("B").left
        composeTestRule.mainClock.autoAdvance = false

        composeTestRule.onRoot().performTouchInput { up() }
        advanceFramesUntil { !isShown(EDIT_GRID_DRAGGED_PILL_TAG) }
        val bounds = listOf(boundsOf("C") to boundsOf("B")) + framesUntilSettled { boundsOf("C") to boundsOf("B") }

        assertGlides(letGoAt, bounds.map { it.first.left })
        assertGlides(nextBefore, bounds.map { it.second.left })
        assertEquals(boundsOf("A").right + spacing, boundsOf("C").left, 1f)
        assertEquals(boundsOf("C").right + spacing, boundsOf("B").left, 1f)
        assertEquals(listOf("A", "C", "B"), store.shownIds())
    }

    @Test
    fun `WHEN a hidden item is dragged among the hidden ones THEN nothing is saved and the user feels nothing`() {
        val store = setContent(shown = listOf("A"), hidden = listOf("B", "C", "D"))

        pickUp("B")
        moveTo { boundsOf("D").center }
        release()

        assertEquals(listOf("B", "C", "D"), store.hiddenIds())
        assertTrue(actions.none { it is ItemsChanged })
        assertTrue(hapticFeedback.performed.isEmpty())
    }

    @Test
    fun `WHILE the only hidden item is dragged THEN the area to hide items is shown`() {
        setContent(shown = listOf("A"), hidden = listOf("B"))
        composeTestRule.onNodeWithText(dragToHide).assertDoesNotExist()

        pickUp("B")

        composeTestRule.onNodeWithText(dragToHide).assertExists()
    }

    @Test
    fun `WHILE the only shown item is dragged THEN the hidden items title stays where it was`() {
        setContent(shown = listOf("A"))
        val titleBounds = textBoundsOf(hiddenItemsTitle)

        pickUp("A")
        assertEquals(titleBounds, textBoundsOf(hiddenItemsTitle))

        moveTo { textBoundsOf(dragToHide).center }
        assertEquals(titleBounds, textBoundsOf(hiddenItemsTitle))
    }

    @Test
    fun `WHEN a hidden item is moved vertically THEN it is dragged and the screen does not scroll`() {
        setContent(shown = listOf("A"), hidden = listOf("B"), height = 200.dp)

        pickUp("B", by = { Offset(0f, -viewConfiguration.touchSlop * 3) })

        composeTestRule.onNodeWithTag(EDIT_GRID_DRAGGED_PILL_TAG).assertExists()
        assertEquals(0f, scrolledByValue())
    }

    @Test
    fun `GIVEN a right-to-left layout WHILE a shown item is over the hidden ones THEN the bar is left of the last hidden one`() {
        setContent(shown = listOf("A", "B"), hidden = listOf("C", "D"), layoutDirection = LayoutDirection.Rtl)

        pickUp("A")
        moveTo { boundsOf("C").center }

        assertEquals(boundsOf("D").left - spacing, boundsOfTag(EDIT_GRID_DROP_BAR_TAG).right, 1f)
    }

    private fun SemanticsNodeInteraction.textColor(): Color {
        val layouts = mutableListOf<TextLayoutResult>()
        performSemanticsAction(SemanticsActions.GetTextLayoutResult) { assertTrue(it(layouts)) }
        return layouts.single().layoutInput.style.color
    }

    @Test
    fun `WHILE an item is dragged THEN in each frame its copy is whole and moves with the finger`() {
        setContent(shown = listOf("A", "B", "C", "D"))
        val start = boundsOf("A").center
        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.onRoot().performTouchInput {
            down(start)
            moveBy(Offset(0f, viewConfiguration.touchSlop * 1.5f))
        }
        advanceFramesUntil { isShown(EDIT_GRID_DRAGGED_PILL_TAG) }
        assertCopyIsWhole()
        composeTestRule.mainClock.advanceTimeByFrame()

        val step = Offset(20f, 5f)
        repeat(MAX_FRAMES) {
            val before = boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG)
            composeTestRule.onRoot().performTouchInput { moveBy(step) }
            composeTestRule.mainClock.advanceTimeByFrame()
            assertEquals(before.translate(step), boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG))
            assertCopyIsWhole()
        }
    }

    @Test
    fun `GIVEN an item gliding over others WHEN it is pressed and moved a few frames later THEN it is dragged from the point it was pressed at`() {
        setContent(shown = listOf("A", "B", "C", "D"))
        pickUp("D")
        moveTo { boundsOf("B").center }
        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.onRoot().performTouchInput { cancel() }
        advanceFramesUntil { !isShown(EDIT_GRID_DRAGGED_PILL_TAG) }
        repeat(MAX_FRAMES) { composeTestRule.mainClock.advanceTimeByFrame() }
        var finger = boundsOf("D").center
        assertTrue(finger in boundsOf("C"))

        composeTestRule.onRoot().performTouchInput { down(finger) }
        repeat(3) { composeTestRule.mainClock.advanceTimeByFrame() }
        composeTestRule.onRoot().performTouchInput {
            finger += Offset(-viewConfiguration.touchSlop * 1.5f, 0f)
            moveTo(finger)
        }
        advanceFramesUntil { isShown(EDIT_GRID_DRAGGED_PILL_TAG) }
        composeTestRule.mainClock.advanceTimeByFrame()

        pillOf("D").assertDoesNotExist()
        val copy = boundsOfTag(EDIT_GRID_DRAGGED_PILL_TAG)
        assertEquals(finger.x, copy.center.x, 1f)
        assertEquals(finger.y, copy.center.y, 1f)
    }

    @Test
    fun `GIVEN items still getting narrower WHEN one is picked up THEN the others end as wide as they were at rest`() {
        setContent(shown = listOf("A", "B", "C"), hidden = listOf("D"))
        val width = boundsOf("B").width
        pickUp("A")
        moveTo { boundsOf("D").center }
        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.onRoot().performTouchInput { cancel() }
        advanceFramesUntil { !isShown(EDIT_GRID_DRAGGED_PILL_TAG) }
        repeat(MAX_FRAMES) { composeTestRule.mainClock.advanceTimeByFrame() }
        val pressed = boundsOf("B")
        assertTrue(pressed.width > width + 5)

        composeTestRule.onRoot().performTouchInput {
            down(pressed.center)
            moveBy(Offset(0f, viewConfiguration.touchSlop * 1.5f))
        }
        framesUntilSettled { boundsOf("A").width }

        pillOf("B").assertDoesNotExist()
        listOf("A", "C").forEach { assertEquals(width, boundsOf(it).width, 1f) }
    }

    @Test
    fun `WHEN the touch is cancelled while a shown item is over the hidden ones THEN it glides back over them`() {
        setContent(shown = listOf("A", "B"), hidden = listOf("C"))
        pickUp("A")
        moveTo { boundsOf("C").center }
        composeTestRule.mainClock.autoAdvance = false

        composeTestRule.onRoot().performTouchInput { cancel() }
        advanceFramesUntil { !isShown(EDIT_GRID_DRAGGED_PILL_TAG) }

        assertDrawnOver(pillOf("A"), pillOf("C"))
    }

    private fun setContent(
        shown: List<String>,
        hidden: List<String> = emptyList(),
        height: Dp? = null,
        layoutDirection: LayoutDirection = LayoutDirection.Ltr,
        showTitles: Boolean = false,
        withoutIcon: Set<String> = emptySet(),
    ): CustomizableMenuItemsStore {
        val capture: Middleware<CustomizableMenuItemsState, CustomizableMenuItemsAction> = { _, next, action ->
            actions.add(action)
            next(action)
        }
        val state =
            CustomizableMenuItemsState(
                items = shown.map { item(it, hasIcon = it !in withoutIcon) },
                hiddenItems = hidden.map { item(it, hasIcon = it !in withoutIcon) },
            )
        val store = CustomizableMenuItemsStore(initialState = state, middleware = listOf(capture))
        composeTestRule.setContent {
            AcornTheme {
                CompositionLocalProvider(
                    LocalHapticFeedback provides hapticFeedback,
                    LocalLayoutDirection provides layoutDirection,
                ) {
                    Box(modifier = if (height == null) Modifier else Modifier.height(height)) {
                        EditMenuGridItemsContent(store = store, showTitles = showTitles)
                    }
                }
            }
        }
        return store
    }

    private fun CustomizableMenuItemsStore.shownIds() = state.items.map { it.id }

    private fun CustomizableMenuItemsStore.hiddenIds() = state.hiddenItems.map { it.id }

    private fun textBoundsOf(text: String): Rect =
        composeTestRule.onNodeWithText(text).fetchSemanticsNode().boundsInRoot

    /** Press the item with [name] in its center and move [by] more than the touch slop, for it to be dragged. */
    private fun pickUp(
        name: String,
        by: TouchInjectionScope.() -> Offset = { Offset(0f, viewConfiguration.touchSlop * 1.5f) },
    ) {
        val start = boundsOf(name).center
        composeTestRule.onRoot().performTouchInput {
            down(start)
            moveBy(by())
        }
        composeTestRule.waitForIdle()
    }

    /** Move the finger in steps to [position], evaluated once the item was picked up. */
    private fun moveTo(position: () -> Offset) {
        val to = position()
        var from = Offset.Zero
        composeTestRule.onRoot().performTouchInput { from = checkNotNull(currentPosition()) }
        repeat(MOVE_STEPS) {
            composeTestRule.onRoot().performTouchInput { moveBy((to - from) / MOVE_STEPS.toFloat()) }
            composeTestRule.waitForIdle()
        }
    }

    private fun release() {
        composeTestRule.onRoot().performTouchInput { up() }
        composeTestRule.waitForIdle()
    }

    /** The middle of the space between the items with the names [left] and [right], next to each other. */
    private fun between(left: String, right: String): Offset {
        val leftBounds = boundsOf(left)
        return Offset((leftBounds.right + boundsOf(right).left) / 2, leftBounds.center.y)
    }

    private val spacing
        get() = with(composeTestRule.density) { 8.dp.toPx() }

    private fun assertBarIsBetween(left: Rect, right: Rect) {
        val bar = boundsOfTag(EDIT_GRID_DROP_BAR_TAG)
        assertEquals(with(composeTestRule.density) { 4.dp.toPx() }, bar.width, 1f)
        assertEquals(left.right + spacing, bar.left, 1f)
        assertEquals(right.left - spacing, bar.right, 1f)
    }

    /** The [value] in each frame until everything is still, with the clock not advancing by itself. */
    private fun <T> framesUntilSettled(value: () -> T): List<T> =
        List(SETTLE_FRAMES) {
            composeTestRule.mainClock.advanceTimeByFrame()
            value()
        }

    /** Check that the positions in [frames] go from [start] to another one without jumping there or going back. */
    private fun assertGlides(start: Float, frames: List<Float>) {
        val positions = listOf(start) + frames
        val end = positions.last()
        assertNotEquals(start, end, 1f)
        assertTrue("$positions", positions.zipWithNext().all { (a, b) -> abs(b - end) <= abs(a - end) })
        assertTrue("$positions", positions.zipWithNext().all { (a, b) -> abs(b - a) < abs(end - start) / 2 })
        assertTrue("$positions", positions.all { it in min(start, end)..max(start, end) })
    }

    /** Check that [top] is drawn over [bottom]. The children of a semantics node are in the order they are painted. */
    private fun assertDrawnOver(top: SemanticsNodeInteraction, bottom: SemanticsNodeInteraction) {
        val ids = composeTestRule.onAllNodes(SemanticsMatcher("Any node") { true }).fetchSemanticsNodes().map { it.id }
        assertTrue(ids.indexOf(top.fetchSemanticsNode().id) > ids.indexOf(bottom.fetchSemanticsNode().id))
    }

    /** Check that no part of the copy of the dragged item is cut off. */
    private fun assertCopyIsWhole() {
        val copy = composeTestRule.onNodeWithTag(EDIT_GRID_DRAGGED_PILL_TAG).fetchSemanticsNode()
        assertEquals(Rect(copy.positionInRoot, copy.size.toSize()), copy.boundsInRoot)
    }

    private fun rootBounds() = composeTestRule.onRoot().fetchSemanticsNode().boundsInRoot

    private fun boundsOf(name: String): Rect = pillOf(name).fetchSemanticsNode().boundsInRoot

    /** Where the node with [tag] is, also the part of it outside the screen. */
    private fun boundsOfTag(tag: String): Rect =
        composeTestRule.onNodeWithTag(tag).fetchSemanticsNode().let { Rect(it.positionInRoot, it.size.toSize()) }

    private fun isShown(tag: String) = composeTestRule.onAllNodesWithTag(tag).fetchSemanticsNodes().isNotEmpty()

    /** Advance the clock, which does not advance by itself, a frame at a time until [condition] holds. */
    private fun advanceFramesUntil(condition: () -> Boolean) {
        repeat(MAX_FRAMES) {
            if (condition()) return
            composeTestRule.mainClock.advanceTimeByFrame()
        }
        assertTrue(condition())
    }

    /** The item with [name], which is its content description, or starts it. */
    private fun pillOf(name: String) =
        composeTestRule.onNode(
            SemanticsMatcher("Pill of $name") { node ->
                node.config.getOrNull(SemanticsProperties.ContentDescription).orEmpty().any {
                    it == name || it.startsWith("$name. ")
                }
            }
        )

    private fun scrolledByValue() =
        composeTestRule
            .onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
            .fetchSemanticsNode()
            .config[SemanticsProperties.VerticalScrollAxisRange]
            .value()

    private fun item(title: String, hasIcon: Boolean = true) =
        CustomizableMenuItem(
            id = title,
            item =
                StandardMenuItem(
                    title = MenuItemTitle(Text.String(title)),
                    icon = if (hasIcon) MenuItemIconRes(iconsR.drawable.mozac_ic_settings_24) else null,
                ),
        )

    private class RecordingHapticFeedback : HapticFeedback {
        val performed = mutableListOf<HapticFeedbackType>()

        override fun performHapticFeedback(hapticFeedbackType: HapticFeedbackType) {
            performed += hapticFeedbackType
        }
    }
}

private const val MOVE_STEPS = 10
private const val MAX_FRAMES = 5
private const val SETTLE_FRAMES = 60
