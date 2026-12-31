/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.text.Text
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.menu.R
import mozilla.components.compose.menu.data.CustomizableMenuItem
import mozilla.components.compose.menu.data.MenuItemTitle
import mozilla.components.compose.menu.data.StandardMenuItem
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.AttemptedEmptySection
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.ItemsChanged
import mozilla.components.compose.menu.store.CustomizableMenuItemsState
import mozilla.components.compose.menu.store.CustomizableMenuItemsStore
import mozilla.components.compose.menu.store.MenuMoveMethod
import mozilla.components.compose.menu.ui.MenuItemIconRes
import mozilla.components.compose.menu.ui.utils.AccessibilityFocusTarget
import mozilla.components.lib.state.Middleware
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf

@RunWith(AndroidJUnit4::class)
class EditMenuGridItemsAccessibilityTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val moveLeft = testContext.getString(R.string.mozac_menu_customize_move_left)
    private val moveRight = testContext.getString(R.string.mozac_menu_customize_move_right)
    private val hide = testContext.getString(R.string.mozac_menu_customize_hide_item)
    private val unhide = testContext.getString(R.string.mozac_menu_customize_unhide_item)
    private val actions = mutableListOf<CustomizableMenuItemsAction>()
    private lateinit var view: View

    @Test
    fun `THEN a shown item is a single node reading its name and its position among the shown items`() {
        setContent(shown = listOf("Back", "Forward", "Share", "Refresh"), showTitles = true)

        assertSingleNode("Forward", description = "Forward. Position 2 of 4")
    }

    @Test
    fun `THEN a hidden item is a single node reading its name, that it is hidden and its position among the hidden items`() {
        setContent(shown = listOf("Back"), hidden = listOf("Home"), showTitles = true)

        assertSingleNode("Home", description = "Home. Hidden. Position 1 of 1")
    }

    @Test
    fun `THEN an item only has the actions it can do`() {
        setContent(shown = listOf("Back", "Forward", "Share"), hidden = listOf("Home"))

        assertEquals(listOf(moveRight, hide), actionLabelsOf(shownItem("Back", 1, 3)))
        assertEquals(listOf(moveLeft, moveRight, hide), actionLabelsOf(shownItem("Forward", 2, 3)))
        assertEquals(listOf(moveLeft, hide), actionLabelsOf(shownItem("Share", 3, 3)))
        assertEquals(listOf(unhide), actionLabelsOf(hiddenItem("Home", 1, 1)))
    }

    @Test
    fun `WHEN the move right action of an item is done THEN it is moved after the next one and announced`() {
        val store = setContent(shown = listOf("Back", "Forward", "Share"))

        performAction(shownItem("Back", 1, 3), moveRight)

        assertEquals(listOf("Forward", "Back", "Share"), store.shownIds())
        assertEquals(
            ItemsChanged(
                items = store.state.items,
                hiddenItems = emptyList(),
                movedItemId = "Back",
                method = MenuMoveMethod.ACCESSIBILITY_ACTION,
            ),
            actions.filterIsInstance<ItemsChanged>().single(),
        )
        assertAnnounced(R.string.mozac_menu_customize_item_moved, "Back", 2, 3)
    }

    @Test
    fun `GIVEN the only shown item WHEN its hide action is done THEN the user is told the section cannot be empty AND it is still shown`() {
        val store = setContent(shown = listOf("Back"))

        performAction(shownItem("Back", 1, 1), hide)

        assertEquals(listOf(AttemptedEmptySection("Back")), actions.filterIsInstance<AttemptedEmptySection>())
        assertTrue(actions.none { it is ItemsChanged })
        assertEquals(listOf("Back"), store.shownIds())
    }

    @Test
    fun `WHEN the unhide action of an item is done THEN it is the last shown one and announced`() {
        val store = setContent(shown = listOf("Back", "Forward"), hidden = listOf("Home", "Share"))

        performAction(hiddenItem("Home", 1, 2), unhide)

        assertEquals(listOf("Back", "Forward", "Home"), store.shownIds())
        assertEquals(listOf("Share"), store.hiddenIds())
        assertAnnounced(R.string.mozac_menu_customize_item_shown, "Home")
    }

    @Test
    fun `GIVEN a screen reader is on WHEN the hide action of an item is done THEN the item is announced as hidden and gets the focus among the hidden ones`() {
        enableTouchExploration()
        setContent(shown = listOf("Back", "Forward"), hidden = listOf("Home"))
        val focusedNodes = recordAccessibilityFocus()

        performAction(shownItem("Forward", 2, 2), hide)

        assertAnnounced(R.string.mozac_menu_customize_item_hidden, "Forward")
        assertEquals(listOf<String?>(hiddenItem("Forward", 2, 2)), focusedNodes)
        composeTestRule.onAllNodes(SemanticsMatcher.keyIsDefined(AccessibilityFocusTarget)).assertCountEquals(0)
    }

    @Test
    fun `GIVEN no screen reader is on WHEN the hide action of an item is done THEN no item is to get the focus`() {
        setContent(shown = listOf("Back", "Forward"))
        val action = customAction(shownItem("Forward", 2, 2), hide)
        composeTestRule.mainClock.autoAdvance = false

        composeTestRule.runOnUiThread { action.action() }

        repeat(FRAMES) {
            composeTestRule.mainClock.advanceTimeByFrame()
            composeTestRule.onAllNodes(SemanticsMatcher.keyIsDefined(AccessibilityFocusTarget)).assertCountEquals(0)
        }
        composeTestRule.onNodeWithContentDescription(hiddenItem("Forward", 1, 1)).assertExists()
    }

    @Test
    fun `GIVEN a screen reader is on WHEN the hide action of an item is done THEN the item is the one to get the focus until it has it`() {
        enableTouchExploration()
        setContent(shown = listOf("Back", "Forward"))
        composeTestRule.mainClock.autoAdvance = false

        val action = customAction(shownItem("Forward", 2, 2), hide)
        composeTestRule.runOnUiThread { action.action() }
        composeTestRule.mainClock.advanceTimeUntil {
            composeTestRule
                .onAllNodesWithContentDescription(hiddenItem("Forward", 1, 1))
                .fetchSemanticsNodes()
                .isNotEmpty()
        }

        composeTestRule
            .onNode(SemanticsMatcher.keyIsDefined(AccessibilityFocusTarget))
            .assert(hasContentDescription(hiddenItem("Forward", 1, 1)))
    }

    @Test
    fun `GIVEN a screen too short for both rows and scrolled to the end WHEN the unhide action is done THEN the shown row is scrolled into view AND the item gets the focus`() {
        enableTouchExploration()
        setContent(shown = listOf("Back", "Forward"), hidden = listOf("Home"), height = 200.dp)
        composeTestRule.onNode(hasScrollAction()).performSemanticsAction(SemanticsActions.ScrollBy) {
            assertTrue(it(0f, 1000f))
        }
        composeTestRule.waitForIdle()
        assertFalse(isInView(shownItem("Back", 1, 2)))
        val focusedNodes = recordAccessibilityFocus()

        performAction(hiddenItem("Home", 1, 1), unhide)

        assertTrue(isInView(shownItem("Home", 3, 3)))
        assertEquals(listOf<String?>(shownItem("Home", 3, 3)), focusedNodes)
    }

    @Test
    fun `GIVEN a screen too short for both rows and scrolled to the top WHEN the hide action is done THEN the hidden row is scrolled into view AND the item gets the focus`() {
        enableTouchExploration()
        setContent(shown = listOf("Back", "Forward"), hidden = listOf("Home"), height = 200.dp)
        assertFalse(isInView(hiddenItem("Home", 1, 1)))
        val focusedNodes = recordAccessibilityFocus()

        performAction(shownItem("Back", 1, 2), hide)

        assertTrue(isInView(hiddenItem("Back", 2, 2)))
        assertEquals(listOf<String?>(hiddenItem("Back", 2, 2)), focusedNodes)
    }

    @Test
    fun `WHILE an item is dragged WHEN the hide action of another one is done THEN nothing is moved AND no item is to get the focus`() {
        enableTouchExploration()
        setContent(shown = listOf("Back", "Forward"), hidden = listOf("Home"))
        val action = customAction(shownItem("Forward", 2, 2), hide)
        composeTestRule.onNodeWithContentDescription(shownItem("Back", 1, 2)).performTouchInput {
            down(center)
            moveBy(Offset(0f, viewConfiguration.touchSlop * 2))
        }
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithTag(EDIT_GRID_DRAGGED_PILL_TAG).assertExists()
        composeTestRule.mainClock.autoAdvance = false

        composeTestRule.runOnUiThread { action.action() }

        repeat(FRAMES) {
            composeTestRule.mainClock.advanceTimeByFrame()
            composeTestRule.onAllNodes(SemanticsMatcher.keyIsDefined(AccessibilityFocusTarget)).assertCountEquals(0)
        }
        assertTrue(actions.none { it is ItemsChanged })
    }

    @Test
    fun `GIVEN a right-to-left layout WHEN the move left action of the first item is done THEN it is second`() {
        val store = setContent(shown = listOf("Back", "Forward", "Share"), layoutDirection = LayoutDirection.Rtl)
        assertEquals(listOf(moveLeft, hide), actionLabelsOf(shownItem("Back", 1, 3)))

        performAction(shownItem("Back", 1, 3), moveLeft)

        assertEquals(listOf("Forward", "Back", "Share"), store.shownIds())
        assertAnnounced(R.string.mozac_menu_customize_item_moved, "Back", 2, 3)
    }

    private fun setContent(
        shown: List<String>,
        hidden: List<String> = emptyList(),
        showTitles: Boolean = false,
        layoutDirection: LayoutDirection = LayoutDirection.Ltr,
        height: Dp? = null,
    ): CustomizableMenuItemsStore {
        val capture: Middleware<CustomizableMenuItemsState, CustomizableMenuItemsAction> = { _, next, action ->
            actions.add(action)
            next(action)
        }
        val state = CustomizableMenuItemsState(items = shown.map { item(it) }, hiddenItems = hidden.map { item(it) })
        val store = CustomizableMenuItemsStore(initialState = state, middleware = listOf(capture))
        composeTestRule.setContent {
            view = LocalView.current
            AcornTheme {
                CompositionLocalProvider(LocalLayoutDirection provides layoutDirection) {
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

    private fun shownItem(name: String, position: Int, count: Int) =
        testContext.getString(R.string.mozac_menu_customize_shown_item, name, position, count)

    private fun hiddenItem(name: String, position: Int, count: Int) =
        testContext.getString(R.string.mozac_menu_customize_hidden_item, name, position, count)

    /** Whether all of the item with [description] is in the part of the content which is not scrolled away. */
    private fun isInView(description: String): Boolean =
        composeTestRule.onNodeWithContentDescription(description).fetchSemanticsNode().let {
            it.boundsInRoot == Rect(it.positionInRoot, it.size.toSize())
        }

    private fun assertSingleNode(name: String, description: String) {
        composeTestRule
            .onAllNodes(hasContentDescription(name, substring = true) or hasText(name, substring = true))
            .assertCountEquals(1)
        composeTestRule.onNodeWithContentDescription(description).assertExists()
    }

    private fun assertAnnounced(@StringRes stringRes: Int, vararg args: Any) {
        composeTestRule
            .onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.LiveRegion))
            .assert(hasContentDescription(testContext.getString(stringRes, *args)))
    }

    private fun actionLabelsOf(description: String) =
        composeTestRule
            .onNodeWithContentDescription(description)
            .fetchSemanticsNode()
            .config[SemanticsActions.CustomActions]
            .map { it.label }

    private fun customAction(description: String, label: String) =
        composeTestRule
            .onNodeWithContentDescription(description)
            .fetchSemanticsNode()
            .config[SemanticsActions.CustomActions]
            .single { it.label == label }

    private fun performAction(description: String, label: String) {
        val action = customAction(description, label)
        composeTestRule.runOnIdle { action.action() }
        composeTestRule.waitForIdle()
    }

    // Compose only lets accessibility focus be placed when a touch exploration service, such as TalkBack, is on.
    private fun enableTouchExploration() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        shadowOf(context.getSystemService(AccessibilityManager::class.java)).apply {
            setEnabled(true)
            setTouchExplorationEnabled(true)
            setEnabledAccessibilityServiceList(listOf(AccessibilityServiceInfo()))
        }
    }

    /**
     * Returns the descriptions of the nodes that accessibility focus is moved to from now on, in order. This records
     * which node each focus event puts it on, as the window of Robolectric clears the focus on its next layout.
     */
    private fun recordAccessibilityFocus(): List<String?> {
        val focusedNodes = mutableListOf<String?>()
        (view.parent as View).accessibilityDelegate =
            object : View.AccessibilityDelegate() {
                override fun onRequestSendAccessibilityEvent(
                    host: ViewGroup,
                    child: View,
                    event: AccessibilityEvent,
                ): Boolean {
                    if (event.eventType == AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED) {
                        focusedNodes +=
                            view.accessibilityNodeProvider
                                .findFocus(AccessibilityNodeInfo.FOCUS_ACCESSIBILITY)
                                ?.contentDescription
                                ?.toString()
                    }
                    return super.onRequestSendAccessibilityEvent(host, child, event)
                }
            }
        return focusedNodes
    }

    private fun item(title: String) =
        CustomizableMenuItem(
            id = title,
            item =
                StandardMenuItem(
                    title = MenuItemTitle(Text.String(title)),
                    icon = MenuItemIconRes(iconsR.drawable.mozac_ic_settings_24),
                ),
        )
}

private const val FRAMES = 5
