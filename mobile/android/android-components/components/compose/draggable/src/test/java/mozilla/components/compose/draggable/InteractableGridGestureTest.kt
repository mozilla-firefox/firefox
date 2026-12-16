/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.draggable

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.assertIs
import mozilla.components.compose.draggable.RecordingItemInteractionHandler.Call
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val GRID_TAG = "interactable-grid"
private const val FLOAT_TOLERANCE = 0.01f

@RunWith(AndroidJUnit4::class)
class InteractableGridGestureTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val keys = (0 until 30).map { "item-$it" }

    @Test
    fun `GIVEN a draggable grid not in multi-select mode WHEN an item is held still during a drag and then moved THEN the drag stays active until release`() {
        val handler = RecordingItemInteractionHandler()
        lateinit var host: GridHostState
        composeTestRule.setContent {
            host = gridHost(handler = handler, isInMultiSelectMode = false)
        }

        var slop = 0f
        composeTestRule.onNodeWithTag(GRID_TAG).performTouchInput {
            slop = viewConfiguration.touchSlop
            longPressAt(Offset(24.dp.toPx(), 120.dp.toPx()))
            holdStillThenMoveUp(slop)
        }

        composeTestRule.runOnIdle {
            assertIs<InteractionState.Grid.Active>(host.interactionState.draggedItem)
            assertEquals(keys[4], host.interactionState.draggedItem.key)
            assertEquals(0f, host.interactionState.draggedItem.cumulatedOffset.x, FLOAT_TOLERANCE)
            assertEquals(
                -(1.5f * slop + 3f * slop),
                host.interactionState.draggedItem.cumulatedOffset.y,
                FLOAT_TOLERANCE,
            )
            assertTrue(Call.DragStart(sourceKey = keys[4], preserveSelectMode = false) in handler.calls)
            assertFalse(Call.DragCancel in handler.calls)
            assertEquals(0, host.gridState.firstVisibleItemIndex)
            assertEquals(0, host.gridState.firstVisibleItemScrollOffset)
        }

        composeTestRule.onNodeWithTag(GRID_TAG).performTouchInput { up() }

        composeTestRule.runOnIdle {
            assertEquals(InteractionState.Grid.None, host.interactionState.draggedItem)
            assertTrue(Call.DragEnd in handler.calls)
            assertFalse(Call.DragCancel in handler.calls)
        }
    }

    @Test
    fun `GIVEN a draggable grid in multi-select mode WHEN an item is held still after moving past the drag threshold and then moved THEN the drag stays active until release`() {
        val handler = RecordingItemInteractionHandler()
        lateinit var host: GridHostState
        composeTestRule.setContent {
            host = gridHost(handler = handler, isInMultiSelectMode = true)
        }

        var slop = 0f
        composeTestRule.onNodeWithTag(GRID_TAG).performTouchInput {
            slop = viewConfiguration.touchSlop
            down(Offset(12.dp.toPx(), 120.dp.toPx()))
            moveBy(Offset(slop * 3f, 0f))
            holdStillThenMoveUp(slop)
        }

        composeTestRule.runOnIdle {
            assertIs<InteractionState.Grid.Active>(host.interactionState.draggedItem)
            assertEquals(keys[4], host.interactionState.draggedItem.key)
            assertEquals(2f * slop, host.interactionState.draggedItem.cumulatedOffset.x, FLOAT_TOLERANCE)
            assertEquals(
                -(1.5f * slop + 3f * slop),
                host.interactionState.draggedItem.cumulatedOffset.y,
                FLOAT_TOLERANCE,
            )
            assertTrue(Call.DragStart(sourceKey = keys[4], preserveSelectMode = true) in handler.calls)
            assertFalse(Call.DragCancel in handler.calls)
            assertEquals(0, host.gridState.firstVisibleItemIndex)
            assertEquals(0, host.gridState.firstVisibleItemScrollOffset)
        }

        composeTestRule.onNodeWithTag(GRID_TAG).performTouchInput { up() }

        composeTestRule.runOnIdle {
            assertEquals(InteractionState.Grid.None, host.interactionState.draggedItem)
            assertTrue(Call.DragEnd in handler.calls)
            assertFalse(Call.DragCancel in handler.calls)
        }
    }

    @Composable
    private fun gridHost(
        handler: RecordingItemInteractionHandler,
        isInMultiSelectMode: Boolean,
    ): GridHostState {
        val gridState = rememberLazyGridState()
        val interactionState =
            createGridInteractionState(
                gridState = gridState,
                itemInteractionHandler = handler,
                ignoredItems = emptySet(),
                liveReorderEnabled = false,
                dragAndDropEnabled = false,
            )
        LazyVerticalGrid(
            columns = GridCells.Fixed(2),
            modifier =
                Modifier.size(200.dp)
                    .testTag(GRID_TAG)
                    .interactableGrid(
                        state = interactionState,
                        isInMultiSelectMode = isInMultiSelectMode,
                    ),
            state = gridState,
        ) {
            items(items = keys, key = { it }) {
                Box(Modifier.fillMaxWidth().height(48.dp))
            }
        }
        return GridHostState(gridState = gridState, interactionState = interactionState)
    }

    private class GridHostState(
        val gridState: LazyGridState,
        val interactionState: GridInteractionState,
    )
}
