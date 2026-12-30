/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.devtools

import androidx.compose.ui.test.SemanticsNodeInteractionCollection
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.matcher.ViewMatchers.isRoot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Test
import org.mozilla.fenix.ui.efficiency.core.ElementResolution
import org.mozilla.fenix.ui.efficiency.core.EspressoUiElement
import org.mozilla.fenix.ui.efficiency.core.Failure
import org.mozilla.fenix.ui.efficiency.core.VerbHost
import org.mozilla.fenix.ui.efficiency.core.driveUntil
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.helpers.SelectorStrategy
import org.mozilla.fenix.ui.efficiency.logging.StepDescriptor
import org.mozilla.fenix.ui.efficiency.logging.StepLogger
import org.mozilla.fenix.ui.efficiency.logging.StepResult
import org.mozilla.fenix.ui.efficiency.logging.TestStatus
import org.mozilla.fenix.ui.efficiency.logging.TimedReporter

/**
 * Unit coverage for [driveUntil], the loop behind mozPressBackUntilPresent / mozPressBackUntilGone / mozSwipeTo.
 *
 * These pin the handling of a *retryable* lookup problem - the "No compose hierarchies found in the app" that
 * [ElementResolution.Error] classifies as transient when another activity (e.g. the system permission dialog) covers
 * Fenix mid-loop. The regression they guard (bug 2009905): driveUntil used to abort on the first such error instead of
 * running its step again, so a single transient miss failed the whole test.
 */
class DriveUntilContractTest {
    private val selector =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TAG,
            value = "target",
            description = "target",
        )

    private val noComposeHierarchy = IllegalStateException("No compose hierarchies found in the app")

    @Test
    fun pressBackUntilPresentDrivesThroughTransientComposeMissesThenSucceeds() {
        val logger = RecordingStepLogger()
        // The permission activity covers Fenix for the first two looks, then the target's hierarchy comes back.
        val host =
            SequencedVerbHost(
                TimedReporter(logger),
                listOf(
                    ElementResolution.Error(noComposeHierarchy),
                    ElementResolution.Error(noComposeHierarchy),
                    ElementResolution.Found(EspressoUiElement(onView(isRoot()))),
                ),
            )
        var steps = 0

        host.driveUntil(
            verb = "press_back_until_present",
            selector = selector,
            attempts = 5,
            want = true,
            probe = { true },
            step = { steps += 1 },
        )

        // Pressed back past the two covered looks rather than throwing on the first - the whole point of the fix.
        assertEquals(2, steps)
        assertEquals(3, host.locateCalls)
        assertEquals("OK", logger.completed.last().args["outcome"])
    }

    @Test
    fun pressBackUntilGoneDoesNotReadATransientMissAsGone() {
        val logger = RecordingStepLogger()
        // A transient miss, then a genuine absence. A want=false loop must not read the transient miss as "gone": the
        // retryable error leaves matched == null, which would otherwise satisfy want=false and report success on
        // attempt 0 without pressing back. This guards that driveUntil keeps driving until the real absence.
        val host =
            SequencedVerbHost(
                TimedReporter(logger),
                listOf(
                    ElementResolution.Error(noComposeHierarchy),
                    ElementResolution.Absent,
                ),
            )
        var steps = 0

        host.driveUntil(
            verb = "press_back_until_gone",
            selector = selector,
            attempts = 5,
            want = false,
            step = { steps += 1 },
        )

        // Drove once past the transient miss and only reported "gone" off the real absence.
        assertEquals(1, steps)
        assertEquals("OK", logger.completed.last().args["outcome"])
    }

    @Test
    fun nonRetryableResolutionErrorStillAbortsImmediatelyWithoutDriving() {
        val logger = RecordingStepLogger()
        val fatal = IllegalStateException("resolver broke")
        val host = SequencedVerbHost(TimedReporter(logger), listOf(ElementResolution.Error(fatal)))
        var steps = 0

        val thrown = runCatching {
            host.driveUntil(
                verb = "press_back_until_present",
                selector = selector,
                attempts = 5,
                want = true,
                probe = { true },
                step = { steps += 1 },
            )
        }
            .exceptionOrNull()

        // A non-transient error is a real failure: surface it on the first look, do not keep driving.
        assertSame(fatal, thrown)
        assertEquals(0, steps)
        assertEquals(1, host.locateCalls)
        assertEquals(Failure.RESOLUTION_ERROR, logger.completed.last().args["failure"])
    }

    @Test
    fun driveUntilRunningOutOnTransientMissesSurfacesTheLookupErrorNotPresence() {
        val logger = RecordingStepLogger()
        // Every look is a transient miss: the hierarchy never comes back within the attempt budget.
        val host =
            SequencedVerbHost(
                TimedReporter(logger),
                listOf(ElementResolution.Error(noComposeHierarchy)),
            )
        var steps = 0

        val thrown = runCatching {
            host.driveUntil(
                verb = "press_back_until_gone",
                selector = selector,
                attempts = 2,
                want = false,
                step = { steps += 1 },
            )
        }
            .exceptionOrNull()

        // When the loop keeps driving through retryable misses but the hierarchy never returns, the exit must surface
        // the real lookup error (RESOLUTION_ERROR) rather than the generic "still not gone" / STILL_PRESENT, which
        // would otherwise blame the element's presence though it was never observed.
        assertSame(noComposeHierarchy, thrown)
        assertEquals(2, steps)
        assertEquals(3, host.locateCalls)
        assertEquals(Failure.RESOLUTION_ERROR, logger.completed.last().args["failure"])
    }

    private class SequencedVerbHost(
        private val timedReporter: TimedReporter,
        private val resolutions: List<ElementResolution>,
    ) : VerbHost {
        var locateCalls = 0
            private set

        override fun reporter() = timedReporter

        override fun locate(selector: Selector, applyPreconditions: Boolean): ElementResolution {
            val resolution = resolutions[minOf(locateCalls, resolutions.lastIndex)]
            locateCalls += 1
            return resolution
        }

        override fun locateAll(selector: Selector): SemanticsNodeInteractionCollection? = null

        override fun dismissOverlays(excluding: Set<Selector>): Boolean = false

        override fun dumpFailure(label: String) = Unit

        override fun stepId(prefix: String, description: String) = "$prefix-$description"
    }

    private class RecordingStepLogger : StepLogger {
        val completed = mutableListOf<StepDescriptor>()

        override fun testStart(testId: String, meta: Map<String, Any?>) = Unit

        override fun testEnd(testId: String, status: TestStatus) = Unit

        override fun stepStart(step: StepDescriptor) = Unit

        override fun stepEnd(step: StepDescriptor, result: StepResult) {
            completed += step
        }

        override fun record(type: String, fields: Map<String, Any?>) = Unit
    }
}
