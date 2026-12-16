/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.draggable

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
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val LIST_TAG = "draggable-list"
private const val FLOAT_TOLERANCE = 0.01f

@RunWith(AndroidJUnit4::class)
class DragGestureDetectorsTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val keys = (0 until 30).map { "item-$it" }

    @Test
    fun `GIVEN an active drag after a long press WHEN the pointer is held still and then moved THEN the drag continues without scrolling`() {
        val recorder = DragRecorder()
        lateinit var listState: LazyListState
        composeTestRule.setContent {
            listState = dragHost(recorder = recorder)
        }

        var slop = 0f
        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            slop = viewConfiguration.touchSlop
            longPressAt(Offset(24.dp.toPx(), 120.dp.toPx()))
            holdStillThenMoveUp(slop)
        }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.starts)
            assertEquals(0, recorder.cancels)
            assertEquals(0, recorder.ends)
            assertEquals(0, listState.firstVisibleItemIndex)
            assertEquals(0, listState.firstVisibleItemScrollOffset)
            val dySum = recorder.drags.sumOf { it.y.toDouble() }.toFloat()
            assertEquals(-(1.5f * slop + 3f * slop), dySum, FLOAT_TOLERANCE)
            assertTrue(recorder.drags.none { it == Offset.Zero })
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput { up() }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.ends)
            assertEquals(0, recorder.cancels)
        }
    }

    @Test
    fun `GIVEN a pointer held still before the long press and again during the drag WHEN it is moved THEN the drag starts and continues without scrolling`() {
        val recorder = DragRecorder()
        lateinit var listState: LazyListState
        composeTestRule.setContent {
            listState = dragHost(recorder = recorder)
        }

        var slop = 0f
        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            slop = viewConfiguration.touchSlop
            longPressHoldingStill(Offset(24.dp.toPx(), 120.dp.toPx()))
            holdStillThenMoveUp(slop)
        }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.starts)
            assertEquals(0, recorder.cancels)
            assertEquals(0, recorder.ends)
            assertEquals(0, listState.firstVisibleItemIndex)
            assertEquals(0, listState.firstVisibleItemScrollOffset)
            val dySum = recorder.drags.sumOf { it.y.toDouble() }.toFloat()
            assertEquals(-(1.5f * slop + 3f * slop), dySum, FLOAT_TOLERANCE)
            assertTrue(recorder.drags.none { it == Offset.Zero })
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput { up() }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.ends)
            assertEquals(0, recorder.cancels)
        }
    }

    @Test
    fun `GIVEN a drag start that is rejected WHEN the pointer moves upward after a long press THEN nothing is dragged and the list scrolls`() {
        val recorder = DragRecorder()
        lateinit var listState: LazyListState
        composeTestRule.setContent {
            listState = dragHost(recorder = recorder, onDragStart = { false })
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            longPressAt(Offset(24.dp.toPx(), bottom - 30.dp.toPx()))
            repeat(5) { moveBy(Offset(0f, -30.dp.toPx())) }
            up()
        }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.starts)
            assertTrue(recorder.drags.isEmpty())
            assertEquals(0, recorder.ends)
            assertEquals(0, recorder.cancels)
            assertTrue(listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 0)
        }
    }

    @Test
    fun `GIVEN a child that consumes the release WHEN the pointer is lifted after dragging THEN the drag is cancelled`() {
        val recorder = DragRecorder()
        composeTestRule.setContent {
            dragHost(recorder = recorder) {
                Box(
                    modifier =
                        Modifier.fillMaxWidth().height(48.dp).pointerInput(Unit) {
                            awaitPointerEventScope {
                                while (true) {
                                    val event = awaitPointerEvent(PointerEventPass.Main)
                                    event.changes.forEach { change ->
                                        if (change.changedToUp()) {
                                            change.consume()
                                        }
                                    }
                                }
                            }
                        }
                )
            }
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            val slop = viewConfiguration.touchSlop
            longPressAt(Offset(24.dp.toPx(), 120.dp.toPx()))
            repeat(3) { moveBy(Offset(0f, -slop / 2f)) }
        }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.starts)
            assertEquals(0, recorder.cancels)
            assertEquals(0, recorder.ends)
            assertTrue(recorder.drags.isNotEmpty())
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput { up() }

        composeTestRule.runOnIdle {
            assertEquals(0, recorder.ends)
            assertEquals(1, recorder.cancels)
        }
    }

    @Test
    fun `GIVEN an active drag WHEN a second finger touches down and the first lifts THEN the second finger continues the drag`() {
        val recorder = DragRecorder()
        lateinit var listState: LazyListState
        composeTestRule.setContent {
            listState = dragHost(recorder = recorder)
        }

        var slop = 0f
        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            slop = viewConfiguration.touchSlop
            longPressAt(Offset(24.dp.toPx(), 120.dp.toPx()), pointerId = 0)
            repeat(3) { moveBy(0, Offset(0f, -slop / 2f)) }
            down(1, Offset(right - 24.dp.toPx(), 120.dp.toPx()))
            up(0)
        }

        var dragsBeforeHandover = 0
        composeTestRule.runOnIdle {
            assertEquals(1, recorder.starts)
            assertEquals(0, recorder.ends)
            assertEquals(0, recorder.cancels)
            val dyBeforeHandover = recorder.drags.sumOf { it.y.toDouble() }.toFloat()
            assertEquals(-1.5f * slop, dyBeforeHandover, FLOAT_TOLERANCE)
            dragsBeforeHandover = recorder.drags.size
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            repeat(2) { moveBy(1, Offset(0f, -slop * 1.5f)) }
            up(1)
        }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.starts)
            assertEquals(1, recorder.ends)
            assertEquals(0, recorder.cancels)
            val dyAfterHandover = recorder.drags.drop(dragsBeforeHandover).sumOf { it.y.toDouble() }.toFloat()
            assertEquals(-3f * slop, dyAfterHandover, FLOAT_TOLERANCE)
            assertEquals(0, listState.firstVisibleItemIndex)
            assertEquals(0, listState.firstVisibleItemScrollOffset)
        }
    }

    @Test
    fun `GIVEN an active drag WHEN the gesture is cancelled by the system THEN the drag is cancelled`() {
        val recorder = DragRecorder()
        composeTestRule.setContent {
            dragHost(recorder = recorder)
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            val slop = viewConfiguration.touchSlop
            longPressAt(Offset(24.dp.toPx(), 120.dp.toPx()))
            repeat(3) { moveBy(Offset(0f, -slop / 2f)) }
        }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.starts)
            assertEquals(0, recorder.cancels)
            assertEquals(0, recorder.ends)
            assertTrue(recorder.drags.isNotEmpty())
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput { cancel() }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.cancels)
            assertEquals(0, recorder.ends)
        }
    }

    @Test
    fun `GIVEN an active drag after moving past the drag threshold WHEN the pointer is held still and then moved THEN the drag continues without scrolling`() {
        val recorder = DragRecorder()
        lateinit var listState: LazyListState
        composeTestRule.setContent {
            listState = dragHost(recorder = recorder, detector = PointerInputScope::detectDrag)
        }

        var slop = 0f
        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            slop = viewConfiguration.touchSlop
            down(Offset(12.dp.toPx(), 120.dp.toPx()))
            moveBy(Offset(slop * 3f, 0f))
            holdStillThenMoveUp(slop)
        }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.starts)
            assertEquals(0, recorder.cancels)
            assertEquals(0, recorder.ends)
            assertTrue(recorder.drags.isNotEmpty())
            assertEquals(slop * 2f, recorder.drags.first().x, FLOAT_TOLERANCE)
            assertEquals(0f, recorder.drags.first().y, FLOAT_TOLERANCE)
            val laterDrags = recorder.drags.drop(1)
            val laterDySum = laterDrags.sumOf { it.y.toDouble() }.toFloat()
            assertEquals(-(1.5f * slop + 3f * slop), laterDySum, FLOAT_TOLERANCE)
            assertTrue(laterDrags.none { it == Offset.Zero })
            assertEquals(0, listState.firstVisibleItemIndex)
            assertEquals(0, listState.firstVisibleItemScrollOffset)
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput { up() }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.ends)
            assertEquals(0, recorder.cancels)
        }
    }

    @Test
    fun `GIVEN a pointer held still before the drag threshold WHEN it then moves past the drag threshold THEN the drag starts once and continues without scrolling`() {
        val recorder = DragRecorder()
        lateinit var listState: LazyListState
        composeTestRule.setContent {
            listState = dragHost(recorder = recorder, detector = PointerInputScope::detectDrag)
        }

        var slop = 0f
        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            slop = viewConfiguration.touchSlop
            down(Offset(12.dp.toPx(), 120.dp.toPx()))
            moveBy(Offset(0f, -slop / 2f))
            repeat(3) { move(delayMillis = ZERO_DELTA_DELAY_MS) }
            moveBy(Offset(slop * 2f, 0f))
            moveBy(Offset(0f, -slop * 3f))
        }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.starts)
            assertEquals(0, recorder.cancels)
            assertEquals(0, recorder.ends)
            assertTrue(recorder.drags.isNotEmpty())
            val accumulated = Offset(2f * slop, -slop / 2f)
            val overSlop = accumulated * ((accumulated.getDistance() - slop) / accumulated.getDistance())
            assertEquals(overSlop.x, recorder.drags.first().x, FLOAT_TOLERANCE)
            assertEquals(overSlop.y, recorder.drags.first().y, FLOAT_TOLERANCE)
            val laterDrags = recorder.drags.drop(1)
            assertTrue(laterDrags.none { it == Offset.Zero })
            val laterDySum = laterDrags.sumOf { it.y.toDouble() }.toFloat()
            assertEquals(-3f * slop, laterDySum, FLOAT_TOLERANCE)
            assertEquals(0, listState.firstVisibleItemIndex)
            assertEquals(0, listState.firstVisibleItemScrollOffset)
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput { up() }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.ends)
            assertEquals(0, recorder.cancels)
        }
    }

    @Test
    fun `GIVEN a drag start that is rejected WHEN the pointer moves past the drag threshold repeatedly THEN the drag start is asked for only once and nothing is dragged`() {
        val recorder = DragRecorder()
        var sawEvent = false
        var anyConsumed = false
        composeTestRule.setContent {
            dragHost(
                recorder = recorder,
                onDragStart = { false },
                detector = PointerInputScope::detectDrag,
            ) {
                Box(
                    modifier =
                        Modifier.fillMaxWidth().height(48.dp).pointerInput(Unit) {
                            awaitPointerEventScope {
                                while (true) {
                                    val event = awaitPointerEvent(PointerEventPass.Final)
                                    sawEvent = true
                                    if (event.changes.any { it.isConsumed }) {
                                        anyConsumed = true
                                    }
                                }
                            }
                        }
                )
            }
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            val slop = viewConfiguration.touchSlop
            down(Offset(12.dp.toPx(), 120.dp.toPx()))
            repeat(3) { moveBy(Offset(slop * 3f, 0f)) }
            up()
        }

        composeTestRule.runOnIdle {
            assertEquals(1, recorder.starts)
            assertTrue(recorder.drags.isEmpty())
            assertEquals(0, recorder.ends)
            assertEquals(0, recorder.cancels)
            assertTrue(sawEvent)
            assertFalse(anyConsumed)
        }
    }

    @Test
    fun `GIVEN pointer movement below the drag threshold WHEN the pointer is released THEN no drag starts`() {
        val recorder = DragRecorder()
        var sawEvent = false
        var anyConsumed = false
        composeTestRule.setContent {
            dragHost(recorder = recorder, detector = PointerInputScope::detectDrag) {
                Box(
                    modifier =
                        Modifier.fillMaxWidth().height(48.dp).pointerInput(Unit) {
                            awaitPointerEventScope {
                                while (true) {
                                    val event = awaitPointerEvent(PointerEventPass.Final)
                                    sawEvent = true
                                    if (event.changes.any { it.isConsumed }) {
                                        anyConsumed = true
                                    }
                                }
                            }
                        }
                )
            }
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            val slop = viewConfiguration.touchSlop
            down(Offset(12.dp.toPx(), 120.dp.toPx()))
            moveBy(Offset(slop / 2f, 0f))
            up()
        }

        composeTestRule.runOnIdle {
            assertEquals(0, recorder.starts)
            assertTrue(recorder.drags.isEmpty())
            assertEquals(0, recorder.ends)
            assertEquals(0, recorder.cancels)
            assertTrue(sawEvent)
            assertFalse(anyConsumed)
        }
    }

    @Composable
    private fun dragHost(
        recorder: DragRecorder,
        onDragStart: (Offset) -> Boolean = { true },
        detector:
            suspend PointerInputScope.(
                onDragStart: (Offset) -> Boolean,
                onDragEnd: () -> Unit,
                onDragCancel: () -> Unit,
                onDrag: (PointerInputChange, Offset) -> Unit,
            ) -> Unit =
            PointerInputScope::detectDragAfterLongPress,
        itemContent: @Composable () -> Unit = { Box(Modifier.fillMaxWidth().height(48.dp)) },
    ): LazyListState {
        val listState = rememberLazyListState()
        LazyColumn(
            modifier =
                Modifier.size(200.dp).testTag(LIST_TAG).pointerInput(Unit) {
                    detector(
                        { offset ->
                            recorder.starts++
                            onDragStart(offset)
                        },
                        { recorder.ends++ },
                        { recorder.cancels++ },
                        { _, dragAmount -> recorder.drags += dragAmount },
                    )
                },
            state = listState,
        ) {
            items(items = keys, key = { it }) {
                itemContent()
            }
        }
        return listState
    }

    private class DragRecorder {
        var starts = 0
        val drags = mutableListOf<Offset>()
        var ends = 0
        var cancels = 0
    }
}
