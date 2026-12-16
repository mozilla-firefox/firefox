/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabstray.browser.compose.legacy

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.TouchInjectionScope

internal const val LONG_PRESS_MARGIN_MS = 100L
internal const val ZERO_DELTA_DELAY_MS = 50L

/**
 * Presses at [position] and advances the event clock past the long-press timeout.
 *
 * Copied from the compose-draggable tests.
 */
internal fun TouchInjectionScope.longPressAt(position: Offset) {
    down(position)
    advanceEventTime(viewConfiguration.longPressTimeoutMillis + LONG_PRESS_MARGIN_MS)
}

/**
 * Drags upward past touch slop in three sub-slop steps, holds still across three zero-delta moves, then drags upward
 * again. The initial sub-slop steps put the lazy scroll node into gesture pickup so unconsumed zero-delta moves hand it
 * the gesture.
 */
internal fun TouchInjectionScope.holdStillThenMoveUp(slop: Float) {
    repeat(3) { moveBy(Offset(0f, -slop / 2f)) }
    repeat(3) { move(delayMillis = ZERO_DELTA_DELAY_MS) }
    moveBy(Offset(0f, -slop * 3f))
}

/** Horizontal equivalent of [holdStillThenMoveUp], dragging leftward instead of upward. */
internal fun TouchInjectionScope.holdStillThenMoveLeft(slop: Float) {
    repeat(3) { moveBy(Offset(-slop / 2f, 0f)) }
    repeat(3) { move(delayMillis = ZERO_DELTA_DELAY_MS) }
    moveBy(Offset(-slop * 3f, 0f))
}
