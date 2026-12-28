/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.toolbar

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.TimeUnit
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.support.utils.FakeDateTimeProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.nimbus.TrackersBlockedAnimationMode
import org.mozilla.fenix.utils.Settings

private const val NOW = 1_800_000_000_000L

@RunWith(AndroidJUnit4::class)
class TrackersBlockedAnimationPolicyTest {
    private val settings = Settings(testContext)

    @Test
    fun `GIVEN the control branch WHEN resolving THEN no animation is shown`() {
        assertNull(resolve(TrackersBlockedAnimationMode.CONTROL))
        assertEquals(-1L, settings.trackersBlockedAnimationStartTime)
    }

    @Test
    fun `GIVEN no animation was shown before WHEN resolving THEN both animation branches show the pill and the 48 hours do not start yet`() {
        assertEquals(TrackersBlockedAnimationType.PILL, resolve(TrackersBlockedAnimationMode.FULL_THEN_NONE))
        assertEquals(TrackersBlockedAnimationType.PILL, resolve(TrackersBlockedAnimationMode.FULL_THEN_SUBTLE))
        assertEquals(-1L, settings.trackersBlockedAnimationStartTime)
    }

    @Test
    fun `GIVEN no animation was shown before WHEN one is shown THEN the 48 hours start now`() {
        policy().onAnimationShown()

        assertEquals(NOW, settings.trackersBlockedAnimationStartTime)
    }

    @Test
    fun `GIVEN the first animation was shown 24 hours ago WHEN another one is shown THEN the 48 hours still count from the first`() {
        val startedAt = NOW - TimeUnit.HOURS.toMillis(24)
        settings.trackersBlockedAnimationStartTime = startedAt

        policy().onAnimationShown()

        assertEquals(startedAt, settings.trackersBlockedAnimationStartTime)
    }

    @Test
    fun `GIVEN the first animation was shown one hour ago WHEN resolving THEN both animation branches show the pill`() {
        assertPill(startedAt = NOW - TimeUnit.HOURS.toMillis(1))
    }

    @Test
    fun `GIVEN the first animation was shown almost 48 hours ago WHEN resolving THEN both animation branches show the pill`() {
        assertPill(startedAt = NOW - TimeUnit.HOURS.toMillis(47) - TimeUnit.MINUTES.toMillis(59))
    }

    @Test
    fun `GIVEN the first animation was shown exactly 48 hours ago WHEN resolving THEN both animation branches show the pill`() {
        assertPill(startedAt = NOW - TimeUnit.HOURS.toMillis(48))
    }

    @Test
    fun `GIVEN the first animation was shown 49 hours ago WHEN resolving THEN only the subtle branch shows the check`() {
        assertPastWindow(startedAt = NOW - TimeUnit.HOURS.toMillis(49))
    }

    @Test
    fun `GIVEN the first animation was shown later than the current time WHEN resolving THEN only the subtle branch shows the check`() {
        assertPastWindow(startedAt = NOW + TimeUnit.HOURS.toMillis(1))
    }

    private fun assertPill(startedAt: Long) {
        settings.trackersBlockedAnimationStartTime = startedAt
        assertEquals(TrackersBlockedAnimationType.PILL, resolve(TrackersBlockedAnimationMode.FULL_THEN_NONE))
        assertEquals(TrackersBlockedAnimationType.PILL, resolve(TrackersBlockedAnimationMode.FULL_THEN_SUBTLE))
        assertEquals(startedAt, settings.trackersBlockedAnimationStartTime)
    }

    private fun assertPastWindow(startedAt: Long) {
        settings.trackersBlockedAnimationStartTime = startedAt
        assertNull(resolve(TrackersBlockedAnimationMode.FULL_THEN_NONE))
        assertEquals(TrackersBlockedAnimationType.CHECK, resolve(TrackersBlockedAnimationMode.FULL_THEN_SUBTLE))
        assertEquals(startedAt, settings.trackersBlockedAnimationStartTime)
    }

    private fun policy(mode: TrackersBlockedAnimationMode = TrackersBlockedAnimationMode.FULL_THEN_SUBTLE) =
        TrackersBlockedAnimationPolicy(
            mode = { mode },
            settings = settings,
            dateTimeProvider = FakeDateTimeProvider(currentTime = NOW),
        )

    private fun resolve(mode: TrackersBlockedAnimationMode) = policy(mode).resolve()
}
