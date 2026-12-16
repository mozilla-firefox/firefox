/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.draggable

import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val LIST_TAG = "foundation-draggable-list"
private const val LONG_PRESS_CANARY_MESSAGE =
    "Compose's detectDragGesturesAfterLongPress now keeps a drag with a held-still pointer: " +
        "re-evaluate whether detectDragAfterLongPress is still needed"
private const val LIST_SCROLLED_MESSAGE =
    "The list no longer scrolls when the foundation detector cancels a held-still drag: update this canary"
private const val DRAG_CANARY_MESSAGE =
    "Compose's detectDragGestures now keeps a drag with a held-still pointer: " +
        "re-evaluate whether detectDrag is still needed"

/**
 * Pins the Compose foundation behaviour [detectDragAfterLongPress] and [detectDrag] work around (holding still hands
 * the gesture to the scrolling list). Once Compose fixes it, re-evaluate keeping the detectors: preserve their
 * contracts (`onDragStart` returning false consumes nothing; child-consumed up cancels) and re-run
 * [DragGestureDetectorsTest] on foundation.
 */
@RunWith(AndroidJUnit4::class)
class FoundationDragDetectorsCanaryTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val keys = (0 until 30).map { "item-$it" }

    @Test
    fun `GIVEN the Compose foundation detector for a drag after a long press WHEN the pointer is held still during the drag THEN the drag is cancelled`() {
        val counters = CanaryCounters()
        lateinit var listState: LazyListState
        composeTestRule.setContent {
            listState =
                canaryHost(
                    counters = counters,
                    detector = PointerInputScope::detectDragGesturesAfterLongPress,
                )
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            val slop = viewConfiguration.touchSlop
            longPressAt(Offset(24.dp.toPx(), 120.dp.toPx()))
            holdStillThenMoveUp(slop)
        }

        composeTestRule.runOnIdle {
            assertEquals(1, counters.starts)
            assertEquals(0, counters.ends)
            assertEquals(LONG_PRESS_CANARY_MESSAGE, 1, counters.cancels)
            assertTrue(
                LIST_SCROLLED_MESSAGE,
                listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 0,
            )
        }
    }

    @Test
    fun `GIVEN the Compose foundation detector for a drag WHEN the pointer is held still after passing the drag threshold THEN the drag is cancelled`() {
        val counters = CanaryCounters()
        lateinit var listState: LazyListState
        composeTestRule.setContent {
            listState =
                canaryHost(
                    counters = counters,
                    detector = PointerInputScope::detectDragGestures,
                )
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            val slop = viewConfiguration.touchSlop
            down(Offset(12.dp.toPx(), 120.dp.toPx()))
            moveBy(Offset(slop * 3f, 0f))
            holdStillThenMoveUp(slop)
        }

        composeTestRule.runOnIdle {
            assertEquals(1, counters.starts)
            assertEquals(0, counters.ends)
            assertEquals(DRAG_CANARY_MESSAGE, 1, counters.cancels)
            assertTrue(
                LIST_SCROLLED_MESSAGE,
                listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 0,
            )
        }
    }

    @Composable
    private fun canaryHost(
        counters: CanaryCounters,
        detector:
            suspend PointerInputScope.(
                onDragStart: (Offset) -> Unit,
                onDragEnd: () -> Unit,
                onDragCancel: () -> Unit,
                onDrag: (PointerInputChange, Offset) -> Unit,
            ) -> Unit,
    ): LazyListState {
        val listState = rememberLazyListState()
        LazyColumn(
            modifier =
                Modifier.size(200.dp).testTag(LIST_TAG).pointerInput(Unit) {
                    detector(
                        { counters.starts++ },
                        { counters.ends++ },
                        { counters.cancels++ },
                        { change, _ -> change.consume() },
                    )
                },
            state = listState,
        ) {
            items(items = keys, key = { it }) {
                Box(Modifier.fillMaxWidth().height(48.dp))
            }
        }
        return listState
    }

    private class CanaryCounters {
        var starts = 0
        var ends = 0
        var cancels = 0
    }
}
