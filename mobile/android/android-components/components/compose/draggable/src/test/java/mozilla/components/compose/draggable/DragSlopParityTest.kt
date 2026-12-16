/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.draggable

import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalViewConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performMouseInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val FOUNDATION_TAG = "foundation-drag-box"
private const val DETECT_DRAG_TAG = "detect-drag-box"

/** Fails when Compose foundation changes the drag slop that [detectDrag] copies via `MOUSE_TO_TOUCH_SLOP_RATIO`. */
@RunWith(AndroidJUnit4::class)
class DragSlopParityTest {
    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `GIVEN a mouse pointer WHEN it is dragged by a small distance THEN the drag starts exactly when it does with the Compose foundation detector`() {
        assertSlopParity(
            distances = { slop ->
                val mouseSlop = slop * 0.125f / 18f
                listOf(mouseSlop * 0.5f, mouseSlop * 0.9f, mouseSlop * 1.1f, mouseSlop * 2f, slop * 0.5f)
            }
        ) { distance ->
            performMouseInput {
                moveTo(center)
                press()
                moveBy(Offset(distance, 0f))
                release()
            }
        }
    }

    @Test
    fun `GIVEN a touch pointer WHEN it is dragged by a small distance THEN the drag starts exactly when it does with the Compose foundation detector`() {
        assertSlopParity(distances = { slop -> listOf(slop * 0.5f, slop * 0.99f, slop * 1.01f, slop * 2f) }) { distance
            ->
            performTouchInput {
                down(center)
                moveBy(Offset(distance, 0f))
                up()
            }
        }
    }

    private fun assertSlopParity(
        distances: (slop: Float) -> List<Float>,
        gesture: SemanticsNodeInteraction.(distance: Float) -> Unit,
    ) {
        val counters = ParityCounters()
        var slop = 0f
        composeTestRule.setContent {
            slop = LocalViewConfiguration.current.touchSlop
            ParityHost(counters = counters)
        }
        composeTestRule.waitForIdle()

        val foundationOutcomes = mutableListOf<Boolean>()
        for (distance in distances(slop)) {
            val foundationStarted = didStart(FOUNDATION_TAG, { counters.foundationStarts }) { gesture(distance) }
            val detectDragStarted = didStart(DETECT_DRAG_TAG, { counters.detectDragStarts }) { gesture(distance) }
            foundationOutcomes += foundationStarted
            assertEquals("distance=$distance", foundationStarted, detectDragStarted)
        }

        assertTrue(foundationOutcomes.contains(true))
        assertTrue(foundationOutcomes.contains(false))
    }

    @Composable
    private fun ParityHost(counters: ParityCounters) {
        Row {
            Box(
                modifier =
                    Modifier.size(100.dp).testTag(FOUNDATION_TAG).pointerInput(Unit) {
                        detectDragGestures(
                            onDragStart = { counters.foundationStarts++ },
                            onDrag = { _, _ -> },
                        )
                    }
            )
            Box(
                modifier =
                    Modifier.size(100.dp).testTag(DETECT_DRAG_TAG).pointerInput(Unit) {
                        detectDrag(
                            onDragStart = {
                                counters.detectDragStarts++
                                true
                            },
                            onDragEnd = {},
                            onDragCancel = {},
                            onDrag = { _, _ -> },
                        )
                    }
            )
        }
    }

    private fun didStart(
        tag: String,
        readCount: () -> Int,
        gesture: SemanticsNodeInteraction.() -> Unit,
    ): Boolean {
        val before = readCount()
        composeTestRule.onNodeWithTag(tag).gesture()
        return composeTestRule.runOnIdle { readCount() > before }
    }

    private class ParityCounters {
        var foundationStarts = 0
        var detectDragStarts = 0
    }
}
