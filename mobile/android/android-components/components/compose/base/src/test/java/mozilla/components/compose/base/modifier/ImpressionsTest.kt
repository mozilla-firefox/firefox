/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.modifier

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.LayoutBoundsHolder
import androidx.compose.ui.layout.layoutBounds
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.WindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ImpressionsTest {
    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `GIVEN an item visible from its first layout WHEN it never moves THEN report it once after the minimum duration`() {
        var impressions = 0
        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.setContent {
            Box(Modifier.size(ROW_HEIGHT).onImpression(key = "Test") { impressions++ })
        }

        composeTestRule.mainClock.advanceTimeBy(SHORTER_THAN_DURATION_MS)
        assertEquals(0, impressions)

        composeTestRule.mainClock.advanceTimeBy(REST_OF_DURATION_MS)
        assertEquals(1, impressions)
    }

    @Test
    fun `GIVEN a visible item WHEN it is removed before the minimum duration THEN don't report it`() {
        var impressions = 0
        var isShown by mutableStateOf(true)
        composeTestRule.setContent {
            if (isShown) {
                Box(Modifier.size(ROW_HEIGHT).testTag(ROW_TAG).onImpression(key = "Test") { impressions++ })
            }
        }

        composeTestRule.mainClock.advanceTimeBy(SHORTER_THAN_DURATION_MS)
        isShown = false
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithTag(ROW_TAG).assertDoesNotExist()
        composeTestRule.mainClock.advanceTimeBy(LONGER_THAN_DURATION_MS)

        assertEquals(0, impressions)
    }

    @Test
    fun `GIVEN a visible item WHEN its window loses focus before the minimum duration THEN only report it after focus returns`() {
        var impressions = 0
        var isFocused by mutableStateOf(true)
        composeTestRule.setContent {
            val realWindowInfo = LocalWindowInfo.current
            val windowInfo =
                remember(realWindowInfo) {
                    object : WindowInfo {
                        override val isWindowFocused: Boolean
                            get() = isFocused

                        override val containerSize: IntSize
                            get() = realWindowInfo.containerSize
                    }
                }
            CompositionLocalProvider(LocalWindowInfo provides windowInfo) {
                Box(Modifier.size(ROW_HEIGHT).onImpression(key = "Test") { impressions++ })
            }
        }

        composeTestRule.mainClock.advanceTimeBy(SHORTER_THAN_DURATION_MS)
        isFocused = false
        composeTestRule.waitForIdle()
        composeTestRule.mainClock.advanceTimeBy(LONGER_THAN_DURATION_MS)
        assertEquals(0, impressions)

        isFocused = true
        composeTestRule.waitForIdle()
        composeTestRule.mainClock.advanceTimeBy(SHORTER_THAN_DURATION_MS)
        assertEquals(0, impressions)

        composeTestRule.mainClock.advanceTimeBy(REST_OF_DURATION_MS)
        assertEquals(1, impressions)
    }

    @Test
    fun `GIVEN the impression key changes THEN the timer is reset and impression is not recorded`() {
        var impressions = 0
        var impressionKey by mutableStateOf("A")
        composeTestRule.setContent {
            Box(
                Modifier.size(ROW_HEIGHT)
                    .testTag(ROW_TAG)
                    .onImpression(key = impressionKey, onShown = { impressions++ })
            )
        }
        composeTestRule.mainClock.advanceTimeBy(SHORTER_THAN_DURATION_MS)
        impressionKey = "B"
        composeTestRule.waitForIdle()
        composeTestRule.mainClock.advanceTimeBy(SHORTER_THAN_DURATION_MS)

        assertEquals(0, impressions)
        composeTestRule.mainClock.advanceTimeBy(LONGER_THAN_DURATION_MS)
        assertEquals(1, impressions)
    }

    @Test
    fun `GIVEN the impression key does not change THEN the timer is not reset during recomposition and impression is recorded`() {
        var impressions = 0
        var text = mutableStateOf("Composition1")
        composeTestRule.setContent {
            Box(Modifier.size(ROW_HEIGHT).testTag(ROW_TAG).onImpression(key = "A", onShown = { impressions++ }))
            Text(text = text.value)
        }
        composeTestRule.mainClock.advanceTimeBy(SHORTER_THAN_DURATION_MS)
        // trigger a recomposition without changing a key
        text.value = "Composition2"
        composeTestRule.waitForIdle()
        composeTestRule.mainClock.advanceTimeBy(SHORTER_THAN_DURATION_MS)

        assertEquals(1, impressions)
    }

    @Test
    fun `GIVEN an item less than the minimum fraction inside its viewport THEN don't report it`() {
        assertEquals(0, impressionsWithViewportOverlap(rowOffset = 80.dp))
    }

    @Test
    fun `GIVEN an item more than the minimum fraction inside its viewport THEN report it`() {
        assertEquals(1, impressionsWithViewportOverlap(rowOffset = 70.dp))
    }

    @Test
    fun `GIVEN a minimum fraction of 1 WHEN the item is mostly but not fully inside its viewport THEN don't report it`() {
        val threshold = ImpressionThreshold(minDurationMs = 500L, minFractionVisible = 1f)

        assertEquals(0, impressionsWithViewportOverlap(rowOffset = 55.dp, threshold = threshold))
    }

    @Test
    fun `GIVEN a minimum duration of 0 THEN report the item as soon as it is visible, only once`() {
        var impressions = 0
        val threshold = ImpressionThreshold(minDurationMs = 0L, minFractionVisible = 0.5f)
        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.setContent {
            Box(Modifier.size(ROW_HEIGHT).onImpression(key = "Test", threshold = threshold) { impressions++ })
        }

        composeTestRule.mainClock.advanceTimeByFrame()
        assertEquals(1, impressions)

        composeTestRule.mainClock.advanceTimeBy(LONGER_THAN_DURATION_MS)
        assertEquals(1, impressions)
    }

    @Test
    fun `GIVEN an item covered by the window insets THEN don't report it`() {
        assertEquals(0, impressionsWithTopInset(rowOffset = 0.dp))
    }

    @Test
    fun `GIVEN an item outside the window insets THEN report it`() {
        assertEquals(1, impressionsWithTopInset(rowOffset = 150.dp))
    }

    /** Lays out a [ROW_HEIGHT] item at [rowOffset] next to a 100dp tall viewport, overlapping it vertically only. */
    private fun impressionsWithViewportOverlap(
        rowOffset: Dp,
        threshold: ImpressionThreshold = ImpressionThreshold.Default,
    ): Int {
        var impressions = 0
        composeTestRule.setContent {
            val viewport = remember { LayoutBoundsHolder() }
            Box(Modifier.fillMaxSize()) {
                Box(Modifier.size(100.dp).layoutBounds(viewport))
                Box(
                    Modifier.offset(y = rowOffset).size(ROW_HEIGHT).onImpression(
                        key = "Test",
                        threshold = threshold,
                        viewportBounds = viewport,
                    ) {
                        impressions++
                    }
                )
            }
        }
        composeTestRule.mainClock.advanceTimeBy(LONGER_THAN_DURATION_MS)
        return impressions
    }

    /** Lays out a [ROW_HEIGHT] item at [rowOffset] in a window whose top 100dp are covered by insets. */
    private fun impressionsWithTopInset(rowOffset: Dp): Int {
        var impressions = 0
        composeTestRule.setContent {
            Box(Modifier.fillMaxSize()) {
                Box(
                    Modifier.offset(y = rowOffset).size(ROW_HEIGHT).onImpression(
                        key = "Test",
                        windowInsets = WindowInsets(top = 100.dp),
                    ) {
                        impressions++
                    }
                )
            }
        }
        composeTestRule.mainClock.advanceTimeBy(LONGER_THAN_DURATION_MS)
        return impressions
    }

    private companion object {
        val ROW_HEIGHT = 50.dp
        const val ROW_TAG = "row"
        const val SHORTER_THAN_DURATION_MS = 300L
        const val REST_OF_DURATION_MS = 300L
        const val LONGER_THAN_DURATION_MS = 600L
    }
}
