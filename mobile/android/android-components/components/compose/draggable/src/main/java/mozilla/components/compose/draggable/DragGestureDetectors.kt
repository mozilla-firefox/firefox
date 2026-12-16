/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.draggable

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitLongPressOrCancellation
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerId
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.changedToUpIgnoreConsumed
import androidx.compose.ui.input.pointer.positionChangeIgnoreConsumed
import androidx.compose.ui.platform.ViewConfiguration
import kotlinx.coroutines.CancellationException

/**
 * Detects a drag gesture after a long press, like
 * [androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress].
 *
 * Once [onDragStart] returns `true` to indicate an item was picked up, every event of the dragged pointer is consumed
 * in [PointerEventPass.Initial] (including Move events whose position did not change), so a scrollable ancestor or
 * child cannot take over the gesture on Compose 1.13 when the finger is held still. When [onDragStart] returns `false`,
 * nothing is consumed for the rest of the gesture. The final up event is consumed in [PointerEventPass.Main] after
 * children have seen it; if a child consumed it, [onDragCancel] is called instead of [onDragEnd].
 *
 * @param onDragStart Called after a long press with the pointer position; return `true` if a drag started.
 * @param onDragEnd Called when the last tracked pointer is released without being consumed.
 * @param onDragCancel Called when an active drag is cancelled, interrupted, or its pointer is lost.
 * @param onDrag Called with the pointer change and non-zero position delta before the change is consumed.
 */
suspend fun PointerInputScope.detectDragAfterLongPress(
    onDragStart: (Offset) -> Boolean,
    onDragEnd: () -> Unit,
    onDragCancel: () -> Unit,
    onDrag: (change: PointerInputChange, dragAmount: Offset) -> Unit,
) {
    awaitEachGesture {
        var isDragging = false
        try {
            val down = awaitFirstDown(requireUnconsumed = false)
            val longPress = awaitLongPressOrCancellation(down.id) ?: return@awaitEachGesture
            isDragging = onDragStart(longPress.position)
            if (!isDragging) {
                return@awaitEachGesture
            }
            val completed = dragWhileConsuming(longPress.id, onDrag)
            isDragging = false
            if (completed) {
                onDragEnd()
            } else {
                onDragCancel()
            }
        } catch (e: CancellationException) {
            if (isDragging) {
                onDragCancel()
            }
            throw e
        }
    }
}

private suspend fun AwaitPointerEventScope.dragWhileConsuming(
    pointerId: PointerId,
    onDrag: (PointerInputChange, Offset) -> Unit,
): Boolean {
    if (currentEvent.changes.firstOrNull { it.id == pointerId }?.pressed != true) {
        return false
    }
    var id = pointerId
    while (true) {
        val event = awaitPointerEvent(PointerEventPass.Initial)
        val change = event.changes.firstOrNull { it.id == id }
        when {
            change == null || change.isConsumed -> return false
            change.changedToUpIgnoreConsumed() -> {
                val otherDown = event.changes.firstOrNull { it.pressed }
                if (otherDown != null) {
                    id = otherDown.id
                } else {
                    return consumeFinalUp(id)
                }
            }
            !change.pressed -> return false
            else -> {
                val dragAmount = change.positionChangeIgnoreConsumed()
                if (dragAmount != Offset.Zero) {
                    onDrag(change, dragAmount)
                }
                change.consume()
            }
        }
    }
}

private suspend fun AwaitPointerEventScope.consumeFinalUp(pointerId: PointerId): Boolean {
    val upChange = awaitPointerEvent(PointerEventPass.Main).changes.firstOrNull { it.id == pointerId }
    if (upChange == null || upChange.isConsumed) {
        return false
    }
    upChange.consume()
    return true
}

/**
 * Detects a drag gesture as soon as the pointer moves past the touch or mouse slop, like
 * [androidx.compose.foundation.gestures.detectDragGestures].
 *
 * Nothing is consumed before the slop is reached, and if [onDragStart] returns `false` the start is never retried in
 * the same gesture. Once [onDragStart] returns `true` to indicate an item was picked up, every subsequent event of the
 * dragged pointer is consumed in [PointerEventPass.Initial] (including Move events whose position did not change), so a
 * scrollable ancestor or child cannot take over the gesture on Compose 1.13 when the finger is held still. The final up
 * event is consumed in [PointerEventPass.Main] after children have seen it; if a child consumed it, [onDragCancel] is
 * called instead of [onDragEnd].
 *
 * @param onDragStart Called once slop is reached with the pointer position; return `true` if a drag started.
 * @param onDragEnd Called when the last tracked pointer is released without being consumed.
 * @param onDragCancel Called when an active drag is cancelled, interrupted, or its pointer is lost.
 * @param onDrag Called with the pointer change and drag delta. The first call carries the over-slop, which can be zero,
 *   on the change that crossed the slop and is already consumed; every later call is made before the change is consumed
 *   and only for non-zero position deltas.
 */
suspend fun PointerInputScope.detectDrag(
    onDragStart: (Offset) -> Boolean,
    onDragEnd: () -> Unit,
    onDragCancel: () -> Unit,
    onDrag: (change: PointerInputChange, dragAmount: Offset) -> Unit,
) {
    awaitEachGesture {
        var isDragging = false
        try {
            val down = awaitFirstDown(requireUnconsumed = false)
            var overSlop = Offset.Zero
            val slopChange =
                awaitSlopOrCancellation(down) { change, over ->
                    onDragStart(change.position).also { started ->
                        if (started) {
                            change.consume()
                            overSlop = over
                        }
                    }
                } ?: return@awaitEachGesture
            isDragging = true
            onDrag(slopChange, overSlop)
            val completed = dragWhileConsuming(slopChange.id, onDrag)
            isDragging = false
            if (completed) {
                onDragEnd()
            } else {
                onDragCancel()
            }
        } catch (e: CancellationException) {
            if (isDragging) {
                onDragCancel()
            }
            throw e
        }
    }
}

private suspend fun AwaitPointerEventScope.awaitSlopOrCancellation(
    down: PointerInputChange,
    onSlopReached: (change: PointerInputChange, overSlop: Offset) -> Boolean,
): PointerInputChange? {
    if (currentEvent.changes.firstOrNull { it.id == down.id }?.pressed != true) {
        return null
    }
    val slop = viewConfiguration.pointerSlop(down.type)
    var id = down.id
    var accumulated = Offset.Zero
    while (true) {
        val event = awaitPointerEvent()
        val change = event.changes.firstOrNull { it.id == id }
        if (change == null || change.isConsumed) {
            break
        }
        if (change.changedToUpIgnoreConsumed()) {
            val other = event.changes.firstOrNull { it.pressed } ?: break
            id = other.id
            continue
        }
        accumulated += change.positionChangeIgnoreConsumed()
        val distance = accumulated.getDistance()
        if (distance > 0f && distance >= slop) {
            val overSlop = accumulated * ((distance - slop) / distance)
            return change.takeIf { onSlopReached(it, overSlop) }
        }
        awaitPointerEvent(PointerEventPass.Final)
        if (change.isConsumed) {
            break
        }
    }
    return null
}

/**
 * Compose foundation's mouse/touch slop ratio (0.125.dp / 18.dp), kept private there as `mouseToTouchSlopRatio` in
 * [DragGestureDetector.kt](https://github.com/androidx/androidx/blob/fbc90796b98af8dbcb65893242b6d640cde5f5b1/compose/foundation/foundation/src/commonMain/kotlin/androidx/compose/foundation/gestures/DragGestureDetector.kt)
 */
private const val MOUSE_TO_TOUCH_SLOP_RATIO = 0.125f / 18f

private fun ViewConfiguration.pointerSlop(type: PointerType): Float =
    if (type == PointerType.Mouse) touchSlop * MOUSE_TO_TOUCH_SLOP_RATIO else touchSlop
