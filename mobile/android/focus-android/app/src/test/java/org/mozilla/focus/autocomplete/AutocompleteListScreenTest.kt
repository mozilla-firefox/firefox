/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.autocomplete

import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.autocomplete.AutocompleteListTestTags as Tags
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class AutocompleteListScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val domains = listOf("mozilla.org", "https://www.example.com", "wikipedia.org").toCustomDomainItems()
    private val removed = mutableListOf<CustomDomainItem>()
    private val moves = mutableListOf<Pair<Int, Int>>()
    private val movedUp = mutableListOf<CustomDomainItem>()
    private val movedDown = mutableListOf<CustomDomainItem>()
    private var addClicks = 0

    private val moveUpLabel = testContext.getString(R.string.preference_autocomplete_move_up)
    private val moveDownLabel = testContext.getString(R.string.preference_autocomplete_move_down)

    private fun setContent(items: List<CustomDomainItem> = domains) {
        composeTestRule.setContent {
            FocusTheme {
                AutocompleteListScreen(
                    state = AutocompleteListUiState(domains = items),
                    onRemoveClick = { removed.add(it) },
                    onMove = { from, to -> moves.add(from to to) },
                    onMoveUp = { movedUp.add(it) },
                    onMoveDown = { movedDown.add(it) },
                    onAddClick = { addClicks++ },
                )
            }
        }
    }

    private fun row(index: Int) = composeTestRule.onAllNodesWithTag(Tags.ROW)[index]

    private fun SemanticsNodeInteraction.customActions(): List<CustomAccessibilityAction> =
        fetchSemanticsNode().config.getOrNull(SemanticsActions.CustomActions).orEmpty()

    @Test
    fun `screen shows each URL without scheme or www and the add action last`() {
        setContent()

        composeTestRule.onAllNodesWithTag(Tags.ROW).assertCountEquals(3)
        composeTestRule.onNodeWithText("mozilla.org").assertIsDisplayed()
        composeTestRule.onNodeWithText("example.com").assertIsDisplayed()
        composeTestRule.onNodeWithText("wikipedia.org").assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preference_autocomplete_action_add))
            .assertIsDisplayed()
        val lastRowBottom = row(2).fetchSemanticsNode().boundsInRoot.bottom
        val addTop = composeTestRule.onNodeWithTag(Tags.ADD).fetchSemanticsNode().boundsInRoot.top
        assertTrue("The add action must follow the URLs", addTop >= lastRowBottom)
    }

    @Test
    fun `an empty list shows only the add action`() {
        setContent(items = emptyList())

        composeTestRule.onAllNodesWithTag(Tags.ROW).assertCountEquals(0)
        composeTestRule.onNodeWithTag(Tags.ADD).assertIsDisplayed()
    }

    @Test
    fun `remove button names and removes its URL`() {
        setContent()

        composeTestRule
            .onAllNodesWithTag(Tags.REMOVE)[1]
            .assertContentDescriptionEquals(
                testContext.getString(R.string.preference_autocomplete_remove_content_description, "example.com")
            )
            .performClick()

        assertEquals(listOf(domains[1]), removed)
    }

    @Test
    fun `add action reports clicks`() {
        setContent()

        composeTestRule.onNodeWithTag(Tags.ADD).performClick()

        assertEquals(1, addClicks)
    }

    @Test
    fun `rows offer the moves allowed by their position`() {
        setContent()

        assertEquals(listOf(moveDownLabel), row(0).customActions().map { it.label })
        assertEquals(listOf(moveUpLabel, moveDownLabel), row(1).customActions().map { it.label })
        assertEquals(listOf(moveUpLabel), row(2).customActions().map { it.label })
    }

    @Test
    fun `a single row offers no move`() {
        setContent(items = domains.take(1))

        assertTrue(row(0).customActions().isEmpty())
    }

    @Test
    fun `move actions report their URL`() {
        setContent()
        val actions = row(1).customActions()

        val handled = composeTestRule.runOnIdle {
            listOf(moveUpLabel, moveDownLabel).map { label -> actions.single { it.label == label }.action() }
        }

        assertEquals(listOf(true, true), handled)

        assertEquals(listOf(domains[1]), movedUp)
        assertEquals(listOf(domains[1]), movedDown)
    }

    @Test
    fun `moving a URL with an accessibility action announces its new position`() {
        val accessibilityManager = shadowOf(testContext.getSystemService(AccessibilityManager::class.java))
        accessibilityManager.setEnabled(true)
        var items by mutableStateOf(domains)
        composeTestRule.setContent {
            FocusTheme {
                AutocompleteListScreen(
                    state = AutocompleteListUiState(domains = items),
                    onRemoveClick = {},
                    onMove = { _, _ -> },
                    onMoveUp = { item -> items = listOf(item) + (items - item) },
                    onMoveDown = {},
                    onAddClick = {},
                )
            }
        }
        val moveUp = row(1).customActions().single { it.label == moveUpLabel }

        composeTestRule.runOnIdle { moveUp.action() }
        composeTestRule.waitForIdle()

        @Suppress("DEPRECATION") val announcementType = AccessibilityEvent.TYPE_ANNOUNCEMENT
        val announcements =
            accessibilityManager.sentAccessibilityEvents
                .filter { it.eventType == announcementType }
                .map { it.text.joinToString() }
        assertEquals(
            listOf(testContext.getString(R.string.preference_autocomplete_moved_to_position, 1, domains.size)),
            announcements,
        )
    }

    @Test
    fun `dragging a handle past half of the next row moves its URL down one position`() {
        setContent()

        composeTestRule.onAllNodesWithTag(Tags.HANDLE, useUnmergedTree = true)[0].performTouchInput {
            down(center)
            advanceEventTime(viewConfiguration.longPressTimeoutMillis + LONG_PRESS_MARGIN_MS)
            moveBy(Offset(0f, height * DRAG_ROWS))
            up()
        }

        assertEquals(listOf(0 to 1), moves)
    }

    @Test
    fun `dragging a handle across two rows reports one move per row passed`() {
        setContent()

        dragHandle(index = 0, rows = DRAG_TWO_ROWS)

        assertEquals(listOf(0 to 1, 1 to 2), moves)
    }

    @Test
    fun `dragging a handle up moves its URL up`() {
        setContent()

        dragHandle(index = 2, rows = -DRAG_ROWS)

        assertEquals(listOf(2 to 1), moves)
    }

    @Test
    fun `dragging the last URL down does not move it below the add action`() {
        setContent()

        dragHandle(index = 2, rows = DRAG_TWO_ROWS)

        assertTrue(moves.isEmpty())
    }

    @Test
    fun `dragging a URL past the bottom edge scrolls the list and moves it past the rows scrolled into view`() {
        val longList = (1..LONG_LIST_SIZE).map { "site$it.org" }.toCustomDomainItems()
        composeTestRule.setContent {
            FocusTheme {
                Box(modifier = Modifier.height(SHORT_VIEWPORT_HEIGHT)) {
                    AutocompleteListScreen(
                        state = AutocompleteListUiState(domains = longList),
                        onRemoveClick = {},
                        onMove = { from, to -> moves.add(from to to) },
                        onMoveUp = {},
                        onMoveDown = {},
                        onAddClick = {},
                    )
                }
            }
        }
        val handle = composeTestRule.onAllNodesWithTag(Tags.HANDLE, useUnmergedTree = true)[0]

        handle.performTouchInput {
            down(center)
            advanceEventTime(viewConfiguration.longPressTimeoutMillis + LONG_PRESS_MARGIN_MS)
            moveBy(Offset(0f, height * DRAG_TO_BOTTOM_EDGE_ROWS))
        }
        composeTestRule.mainClock.advanceTimeBy(AUTO_SCROLL_DURATION_MS)
        handle.performTouchInput { up() }

        assertEquals((0 until LONG_LIST_SIZE - 1).map { it to it + 1 }, moves)
    }

    @Test
    fun `remove buttons are disabled while a URL is dragged`() {
        setContent()
        val handle = composeTestRule.onAllNodesWithTag(Tags.HANDLE, useUnmergedTree = true)[0]
        val removeButtons = composeTestRule.onAllNodesWithTag(Tags.REMOVE)

        handle.performTouchInput {
            down(center)
            advanceEventTime(viewConfiguration.longPressTimeoutMillis + LONG_PRESS_MARGIN_MS)
            moveBy(Offset(0f, height * SMALL_DRAG_ROWS))
        }

        (0 until domains.size).forEach { removeButtons[it].assertIsNotEnabled() }

        handle.performTouchInput { up() }

        (0 until domains.size).forEach { removeButtons[it].assertIsEnabled() }
    }

    @Test
    fun `dragging a handle without a long press does not move its URL`() {
        setContent()

        composeTestRule.onAllNodesWithTag(Tags.HANDLE, useUnmergedTree = true)[0].performTouchInput {
            down(center)
            moveBy(Offset(0f, height * DRAG_ROWS))
            up()
        }

        assertTrue(moves.isEmpty())
    }

    private fun dragHandle(index: Int, rows: Float) {
        composeTestRule.onAllNodesWithTag(Tags.HANDLE, useUnmergedTree = true)[index].performTouchInput {
            down(center)
            advanceEventTime(viewConfiguration.longPressTimeoutMillis + LONG_PRESS_MARGIN_MS)
            moveBy(Offset(0f, height * rows))
            up()
        }
    }

    private companion object {
        const val LONG_PRESS_MARGIN_MS = 100L
        const val DRAG_ROWS = 0.75f
        const val DRAG_TWO_ROWS = 1.75f
        const val SMALL_DRAG_ROWS = 0.1f
        const val LONG_LIST_SIZE = 6
        const val DRAG_TO_BOTTOM_EDGE_ROWS = 2.4f
        const val AUTO_SCROLL_DURATION_MS = 2000L
        val SHORT_VIEWPORT_HEIGHT = 150.dp
    }
}
