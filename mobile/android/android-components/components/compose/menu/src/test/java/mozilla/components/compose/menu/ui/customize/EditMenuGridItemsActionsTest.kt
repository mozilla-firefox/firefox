/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.text.Text
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.menu.R
import mozilla.components.compose.menu.data.CustomizableMenuItem
import mozilla.components.compose.menu.data.MenuItemTitle
import mozilla.components.compose.menu.data.StandardMenuItem
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.ItemActionsShown
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.ItemsChanged
import mozilla.components.compose.menu.store.CustomizableMenuItemsState
import mozilla.components.compose.menu.store.CustomizableMenuItemsStore
import mozilla.components.compose.menu.store.MenuMoveMethod
import mozilla.components.compose.menu.ui.MenuItemIconRes
import mozilla.components.lib.state.Middleware
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class EditMenuGridItemsActionsTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val actions = mutableListOf<CustomizableMenuItemsAction>()
    private val moveLeft = testContext.getString(R.string.mozac_menu_customize_move_left)
    private val moveRight = testContext.getString(R.string.mozac_menu_customize_move_right)
    private val hide = testContext.getString(R.string.mozac_menu_customize_hide_item)
    private val unhide = testContext.getString(R.string.mozac_menu_customize_unhide_item)
    private val hapticFeedback = RecordingHapticFeedback()
    private var highlightColor = Color.Unspecified

    @Test
    fun `GIVEN an item with others on both sides WHEN it is held for a long press THEN its actions are shown before it is let go AND the user feels it`() {
        setContent(shown = listOf("A", "B", "C"))

        press("B")
        hold()

        composeTestRule.onNodeWithText(moveLeft).assertIsDisplayed().assertIsEnabled()
        composeTestRule.onNodeWithText(moveRight).assertIsDisplayed().assertIsEnabled()
        composeTestRule.onNodeWithText(hide).assertIsDisplayed().assertIsEnabled()
        composeTestRule.onNodeWithText(unhide).assertDoesNotExist()
        assertEquals(listOf(HapticFeedbackType.LongPress), hapticFeedback.performed)
    }

    @Test
    fun `WHEN an item is long pressed THEN the store is told once that the actions of that item are shown`() {
        setContent(shown = listOf("A", "B"))

        longPress("A")

        assertEquals(listOf(ItemActionsShown("A")), actions.filterIsInstance<ItemActionsShown>())
    }

    @Test
    fun `GIVEN the actions of an item are shown WHEN the screen is recreated THEN they are still shown AND the store is not told again`() {
        val store =
            CustomizableMenuItemsStore(
                initialState = CustomizableMenuItemsState(items = listOf(item("A"), item("B"))),
                middleware =
                    listOf { _, next, action ->
                        actions.add(action)
                        next(action)
                    },
            )
        val restorationTester = StateRestorationTester(composeTestRule)
        restorationTester.setContent { AcornTheme { EditMenuGridItemsContent(store = store, showTitles = false) } }
        longPress("A")
        composeTestRule.onNodeWithText(moveRight).assertIsDisplayed()

        restorationTester.emulateSavedInstanceStateRestore()

        composeTestRule.onNodeWithText(moveRight).assertIsDisplayed()
        assertEquals(listOf(ItemActionsShown("A")), actions.filterIsInstance<ItemActionsShown>())
    }

    @Test
    fun `GIVEN the first item WHEN it is long pressed THEN move left is disabled`() {
        setContent(shown = listOf("A", "B", "C"))

        longPress("A")

        composeTestRule.onNodeWithText(moveLeft).assertIsNotEnabled()
        composeTestRule.onNodeWithText(moveRight).assertIsEnabled()
    }

    @Test
    fun `GIVEN the last item WHEN it is long pressed THEN move right is disabled`() {
        setContent(shown = listOf("A", "B", "C"))

        longPress("C")

        composeTestRule.onNodeWithText(moveLeft).assertIsEnabled()
        composeTestRule.onNodeWithText(moveRight).assertIsNotEnabled()
    }

    @Test
    fun `GIVEN the only shown item WHEN it is long pressed THEN hide is disabled AND tapping it changes nothing`() {
        val store = setContent(shown = listOf("A"))

        longPress("A")
        composeTestRule.onNodeWithText(hide).assertIsNotEnabled()
        composeTestRule.onNodeWithText(hide).performTouchInput {
            down(center)
            up()
        }
        composeTestRule.waitForIdle()

        assertEquals(listOf("A"), store.shownIds())
        assertEquals(emptyList<String>(), store.hiddenIds())
    }

    @Test
    fun `GIVEN a hidden item WHEN it is long pressed THEN only unhide is shown`() {
        setContent(shown = listOf("A"), hidden = listOf("B"))

        longPress("B")

        composeTestRule.onNodeWithText(unhide).assertIsDisplayed().assertIsEnabled()
        listOf(moveLeft, moveRight, hide).forEach { composeTestRule.onNodeWithText(it).assertDoesNotExist() }
    }

    @Test
    fun `WHEN move right is chosen THEN the item is moved after the next one AND the sheet is closed`() {
        val store = setContent(shown = listOf("A", "B", "C"))
        longPress("A")

        choose(moveRight)

        assertEquals(listOf("B", "A", "C"), store.shownIds())
        assertEquals(
            ItemsChanged(
                items = store.state.items,
                hiddenItems = emptyList(),
                movedItemId = "A",
                method = MenuMoveMethod.ACTIONS_SHEET,
            ),
            actions.filterIsInstance<ItemsChanged>().single(),
        )
        composeTestRule.onNodeWithText(moveRight).assertDoesNotExist()
    }

    @Test
    fun `WHEN hide is chosen THEN the item is the last hidden one`() {
        val store = setContent(shown = listOf("A", "B"), hidden = listOf("C"))
        longPress("A")

        choose(hide)

        assertEquals(listOf("B"), store.shownIds())
        assertEquals(listOf("C", "A"), store.hiddenIds())
    }

    @Test
    fun `WHEN hide is chosen THEN the item glides into the hidden row and ends last there`() {
        setContent(shown = listOf("A", "B"), hidden = listOf("C"))
        longPress("A")
        val before = boundsOf("A").top
        composeTestRule.mainClock.autoAdvance = false

        composeTestRule.onNodeWithText(hide).performClick()
        val tops =
            List(SETTLE_FRAMES) {
                composeTestRule.mainClock.advanceTimeByFrame()
                boundsOf("A").top
            }

        val after = tops.last()
        assertTrue(before < after)
        assertEquals((listOf(before) + tops).sorted(), listOf(before) + tops)
        assertTrue("$tops", tops.count { it > before && it < after } > 2)
        assertEquals(boundsOf("C").top, after)
        assertTrue(boundsOf("C").right < boundsOf("A").left)
    }

    @Test
    fun `GIVEN a screen too short for both rows WHEN hide is chosen THEN the hidden row is scrolled into view`() {
        setContent(shown = listOf("A", "B"), hidden = listOf("C"), height = 200.dp)
        assertFalse(isInView("C"))
        longPress("A")

        choose(hide)

        assertTrue(isInView("C"))
        assertTrue(isInView("A"))
    }

    @Test
    fun `WHILE another item is dragged WHEN an action is chosen THEN nothing is moved and the screen does not scroll`() {
        val store = setContent(shown = listOf("A", "B"), hidden = listOf("C"), height = 200.dp)
        longPress("A")
        press("B")
        pillOf("B").performTouchInput { moveBy(Offset(0f, viewConfiguration.touchSlop * 2)) }
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithTag(EDIT_GRID_DRAGGED_PILL_TAG).assertExists()
        val bounds = boundsOf("C")

        choose(hide)

        composeTestRule.onNodeWithText(hide).assertDoesNotExist()
        assertEquals(listOf("A", "B"), store.shownIds())
        assertEquals(listOf("C"), store.hiddenIds())
        assertEquals(bounds, boundsOf("C"))
    }

    @Test
    fun `WHEN unhide is chosen THEN the item is the last shown one`() {
        val store = setContent(shown = listOf("A", "B"), hidden = listOf("C", "D"))
        longPress("C")

        choose(unhide)

        assertEquals(listOf("A", "B", "C"), store.shownIds())
        assertEquals(listOf("D"), store.hiddenIds())
    }

    @Test
    fun `WHEN an item is long pressed and then moved THEN its actions stay shown, it is not dragged AND the screen does not scroll`() {
        val store = setContent(shown = listOf("A", "B", "C"), height = 200.dp)
        val bounds = pillOf("A").fetchSemanticsNode().boundsInRoot

        press("A")
        hold()
        pillOf("A").performTouchInput { moveBy(Offset(width.toFloat(), -height.toFloat())) }
        composeTestRule.waitForIdle()

        composeTestRule.onNodeWithTag(EDIT_GRID_DRAGGED_PILL_TAG).assertDoesNotExist()
        assertEquals(bounds, pillOf("A").fetchSemanticsNode().boundsInRoot)
        pillOf("A").performTouchInput { up() }
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithText(moveRight).assertIsDisplayed()
        assertEquals(listOf("A", "B", "C"), store.shownIds())
    }

    @Test
    fun `WHEN an item is moved before the long press THEN it is dragged AND no actions are shown`() {
        setContent(shown = listOf("A", "B", "C"))

        press("A")
        pillOf("A").performTouchInput { moveBy(Offset(0f, viewConfiguration.touchSlop * 2)) }
        composeTestRule.waitForIdle()
        composeTestRule.mainClock.advanceTimeBy(LONG_TIME_MS)

        composeTestRule.onNodeWithTag(EDIT_GRID_DRAGGED_PILL_TAG).assertExists()
        composeTestRule.onNodeWithText(moveRight).assertDoesNotExist()
    }

    @Test
    fun `WHEN an item is tapped THEN no actions are shown`() {
        setContent(shown = listOf("A", "B", "C"))

        press("B")
        pillOf("B").performTouchInput { up() }
        composeTestRule.waitForIdle()

        composeTestRule.onNodeWithText(moveRight).assertDoesNotExist()
    }

    @Test
    fun `WHILE the actions of a shown item are shown THEN only it is highlighted`() {
        setContent(shown = listOf("A", "B"))
        assertFalse(isHighlighted("A"))

        longPress("A")

        assertTrue(isHighlighted("A"))
        assertFalse(isHighlighted("B"))
    }

    @Test
    fun `WHILE the actions of a hidden item are shown THEN it is highlighted as strongly as a shown one`() {
        setContent(shown = listOf("A"), hidden = listOf("B"))
        assertFalse(isHighlighted("B"))

        longPress("B")

        assertTrue(isHighlighted("B"))
    }

    @Test
    fun `GIVEN a right-to-left layout WHEN move left is chosen for the first item THEN it is moved after the second one`() {
        val store = setContent(shown = listOf("A", "B", "C"), layoutDirection = LayoutDirection.Rtl)
        longPress("A")
        composeTestRule.onNodeWithText(moveRight).assertIsNotEnabled()

        choose(moveLeft)

        assertEquals(listOf("B", "A", "C"), store.shownIds())
    }

    @Test
    fun `GIVEN a right-to-left layout THEN the icons of move left and move right are different and not mirrored`() {
        val items =
            CustomizeMenuItems(
                shown = listOf("A", "B", "C").map { item(it) },
                hidden = emptyList(),
                expandedIds = emptySet(),
            )
        val row = items.shownRows[1] as EditMenuItemsRow.Item
        val icons = mutableMapOf<String, Int>()
        val mirrored = mutableMapOf<String, Boolean>()
        composeTestRule.setContent {
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                editMenuGridItemActions(row, "B", items, isRtl = true).forEach { action ->
                    icons[action.label] = action.icon
                    mirrored[action.label] = ImageVector.vectorResource(action.icon).autoMirror
                }
            }
        }
        composeTestRule.waitForIdle()

        assertEquals(false, mirrored[moveLeft])
        assertEquals(false, mirrored[moveRight])
        assertNotEquals(icons[moveLeft], icons[moveRight])
    }

    @Test
    fun `GIVEN an action was chosen for an item WHEN another one is long pressed THEN its own actions are shown and work`() {
        val store = setContent(shown = listOf("A", "B", "C"), hidden = listOf("D"))
        longPress("A")
        choose(moveRight)

        longPress("D")
        composeTestRule.onNodeWithText(moveRight).assertDoesNotExist()
        choose(unhide)

        assertEquals(listOf("B", "A", "C", "D"), store.shownIds())

        longPress("B")
        composeTestRule.onNodeWithText(moveLeft).assertIsNotEnabled()
        choose(hide)

        assertEquals(listOf("A", "C", "D"), store.shownIds())
        assertEquals(listOf("B"), store.hiddenIds())
    }

    private fun setContent(
        shown: List<String>,
        hidden: List<String> = emptyList(),
        height: Dp? = null,
        layoutDirection: LayoutDirection = LayoutDirection.Ltr,
    ): CustomizableMenuItemsStore {
        val capture: Middleware<CustomizableMenuItemsState, CustomizableMenuItemsAction> = { _, next, action ->
            actions.add(action)
            next(action)
        }
        val state = CustomizableMenuItemsState(items = shown.map { item(it) }, hiddenItems = hidden.map { item(it) })
        val store = CustomizableMenuItemsStore(initialState = state, middleware = listOf(capture))
        composeTestRule.setContent {
            AcornTheme {
                highlightColor = MaterialTheme.colorScheme.tertiary
                CompositionLocalProvider(
                    LocalHapticFeedback provides hapticFeedback,
                    LocalLayoutDirection provides layoutDirection,
                ) {
                    Box(modifier = if (height == null) Modifier else Modifier.height(height)) {
                        EditMenuGridItemsContent(store = store, showTitles = false)
                    }
                }
            }
        }
        return store
    }

    private fun CustomizableMenuItemsStore.shownIds() = state.items.map { it.id }

    private fun CustomizableMenuItemsStore.hiddenIds() = state.hiddenItems.map { it.id }

    private fun press(name: String) = pillOf(name).performTouchInput { down(center) }

    /** Keep the finger where it is for longer than a long press. */
    private fun hold() {
        composeTestRule.mainClock.advanceTimeBy(LONG_TIME_MS)
        composeTestRule.waitForIdle()
    }

    private fun longPress(name: String) {
        press(name)
        hold()
        pillOf(name).performTouchInput { up() }
        composeTestRule.waitForIdle()
    }

    private fun choose(label: String) {
        composeTestRule.onNodeWithText(label).performClick()
        composeTestRule.waitForIdle()
    }

    /** Where the item with [name] is, also the part of it outside the screen. */
    private fun boundsOf(name: String): Rect =
        pillOf(name).fetchSemanticsNode().let { Rect(it.positionInRoot, it.size.toSize()) }

    /** Whether all of the item with [name] is in the part of the content which is not scrolled away. */
    private fun isInView(name: String): Boolean = pillOf(name).fetchSemanticsNode().boundsInRoot == boundsOf(name)

    /** Whether the item with [name] has the border of a highlighted one, in its undimmed color. */
    private fun isHighlighted(name: String): Boolean {
        val pixels = pillOf(name).captureToImage().toPixelMap()
        return pixels[pixels.width / 2, 1] == highlightColor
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

    private fun item(title: String) =
        CustomizableMenuItem(
            id = title,
            item =
                StandardMenuItem(
                    title = MenuItemTitle(Text.String(title)),
                    icon = MenuItemIconRes(iconsR.drawable.mozac_ic_settings_24),
                ),
        )

    private class RecordingHapticFeedback : HapticFeedback {
        val performed = mutableListOf<HapticFeedbackType>()

        override fun performHapticFeedback(hapticFeedbackType: HapticFeedbackType) {
            performed += hapticFeedbackType
        }
    }
}

private const val LONG_TIME_MS = 1000L
private const val SETTLE_FRAMES = 60
