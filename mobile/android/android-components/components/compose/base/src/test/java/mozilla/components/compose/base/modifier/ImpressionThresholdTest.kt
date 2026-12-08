/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.modifier

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class ImpressionThresholdTest {
    @Test
    fun `WHEN the minimum fraction visible is 0 THEN reject the threshold`() {
        assertThrows(IllegalArgumentException::class.java) {
            ImpressionThreshold(minDurationMs = 500L, minFractionVisible = 0f)
        }
    }

    @Test
    fun `WHEN the minimum fraction visible is above 1 THEN reject the threshold`() {
        assertThrows(IllegalArgumentException::class.java) {
            ImpressionThreshold(minDurationMs = 500L, minFractionVisible = 1.1f)
        }
    }

    @Test
    fun `WHEN the minimum duration is negative THEN reject the threshold`() {
        assertThrows(IllegalArgumentException::class.java) {
            ImpressionThreshold(minDurationMs = -1L, minFractionVisible = 0.5f)
        }
    }

    @Test
    fun `WHEN the values are at the edges of their allowed ranges THEN accept the threshold`() {
        val threshold = ImpressionThreshold(minDurationMs = 0L, minFractionVisible = 1f)

        assertEquals(0L, threshold.minDurationMs)
        assertEquals(1f, threshold.minFractionVisible)
    }
}
