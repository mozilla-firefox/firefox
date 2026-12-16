/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabstray.browser.compose.legacy

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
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
import io.mockk.mockk
import io.mockk.verify
import kotlin.test.assertEquals
import kotlin.test.assertNull
import mozilla.components.compose.draggable.ItemInteractionHandler
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val GRID_TAG = "reorderable-grid"
private const val FLOAT_TOLERANCE = 0.01f

@RunWith(AndroidJUnit4::class)
class ReorderableGridGestureTest {
    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `GIVEN a draggable grid not in multi-select mode WHEN an item is held still during a drag and then moved THEN the drag stays active until release`() {
        val handler = mockk<ItemInteractionHandler>(relaxed = true)
        lateinit var host: GridHostState
        composeTestRule.setContent {
            host = gridHost(handler = handler, isInMultiSelectMode = false)
        }

        var slop = 0f
        composeTestRule.onNodeWithTag(GRID_TAG).performTouchInput {
            slop = viewConfiguration.touchSlop
            longPressAt(Offset(24.dp.toPx(), 168.dp.toPx()))
            holdStillThenMoveUp(slop)
        }

        composeTestRule.runOnIdle {
            assertEquals("item-6", host.reorderState.draggingItemKey)
            verify { handler.onDragStart("item-6", false) }
            verify(exactly = 0) { handler.onDragCancel() }
            val offset = host.reorderState.computeItemOffset(6)
            assertEquals(0f, offset.x, FLOAT_TOLERANCE)
            assertEquals(-(1.5f * slop + 3f * slop), offset.y, FLOAT_TOLERANCE)
            assertEquals(0, host.gridState.firstVisibleItemIndex)
            assertEquals(0, host.gridState.firstVisibleItemScrollOffset)
        }

        composeTestRule.onNodeWithTag(GRID_TAG).performTouchInput { up() }

        composeTestRule.runOnIdle {
            assertNull(host.reorderState.draggingItemKey)
        }
    }

    @Test
    fun `GIVEN a draggable grid in multi-select mode WHEN an item is held still after moving past the drag threshold and then moved THEN the drag stays active until release`() {
        val handler = mockk<ItemInteractionHandler>(relaxed = true)
        lateinit var host: GridHostState
        composeTestRule.setContent {
            host = gridHost(handler = handler, isInMultiSelectMode = true)
        }

        var slop = 0f
        composeTestRule.onNodeWithTag(GRID_TAG).performTouchInput {
            slop = viewConfiguration.touchSlop
            down(Offset(12.dp.toPx(), 168.dp.toPx()))
            moveBy(Offset(slop * 3f, 0f))
            holdStillThenMoveUp(slop)
        }

        composeTestRule.runOnIdle {
            assertEquals("item-6", host.reorderState.draggingItemKey)
            verify { handler.onDragStart("item-6", true) }
            verify(exactly = 0) { handler.onDragCancel() }
            val offset = host.reorderState.computeItemOffset(6)
            assertEquals(2f * slop, offset.x, FLOAT_TOLERANCE)
            assertEquals(-(1.5f * slop + 3f * slop), offset.y, FLOAT_TOLERANCE)
            assertEquals(0, host.gridState.firstVisibleItemIndex)
            assertEquals(0, host.gridState.firstVisibleItemScrollOffset)
        }

        composeTestRule.onNodeWithTag(GRID_TAG).performTouchInput { up() }

        composeTestRule.runOnIdle {
            assertNull(host.reorderState.draggingItemKey)
        }
    }

    @Composable
    private fun gridHost(
        handler: ItemInteractionHandler,
        isInMultiSelectMode: Boolean,
    ): GridHostState {
        val gridState = rememberLazyGridState()
        val reorderState =
            createGridReorderState(
                gridState = gridState,
                onMove = { _, _ -> },
                ignoredItems = emptyList(),
                itemInteractionHandler = handler,
            )
        LazyVerticalGrid(
            columns = GridCells.Fixed(2),
            modifier =
                Modifier.size(200.dp)
                    .testTag(GRID_TAG)
                    .detectGridPressAndDragGestures(
                        gridState = gridState,
                        reorderState = reorderState,
                        isInMultiSelectMode = isInMultiSelectMode,
                    ),
            state = gridState,
        ) {
            items(30, key = { "item-$it" }) {
                Box(Modifier.fillMaxWidth().height(48.dp))
            }
        }
        return GridHostState(gridState = gridState, reorderState = reorderState)
    }

    private class GridHostState(
        val gridState: LazyGridState,
        val reorderState: GridReorderState,
    )
}
