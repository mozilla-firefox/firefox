/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.helpers

import android.app.Activity
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.os.SystemClock
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import org.mozilla.fenix.HomeActivity
import org.mozilla.fenix.ui.efficiency.logging.TestLogging

object ActivityEnvironment {
    fun applyOrientation(
        phase: String,
        testId: String,
        requirement: RequiredOrientation,
        activity: () -> Activity,
    ) {
        val before = activity().resources.configuration.orientation
        if (requirement != RequiredOrientation.PRESERVE) {
            val requested =
                when (requirement) {
                    RequiredOrientation.PORTRAIT -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                    RequiredOrientation.LANDSCAPE -> ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
                    RequiredOrientation.PRESERVE -> error("unreachable")
                }
            InstrumentationRegistry.getInstrumentation().runOnMainSync {
                activity().requestedOrientation = requested
            }
            waitForOrientation(testId, requirement, activity)
        }
        TestLogging.installed()
            .record(
                "activityEnvironment",
                mapOf(
                    "phase" to phase,
                    "testId" to testId,
                    "requiredOrientation" to requirement.name,
                    "beforeOrientation" to before,
                    "afterOrientation" to activity().resources.configuration.orientation,
                ),
            )
    }

    /**
     * Recreates [original], as Android does on a configuration change, and waits until a different [HomeActivity] of
     * the same task is resumed and [waitForIdle] returns. Returns that new activity.
     *
     * The wait is on the lifecycle monitor, not on the main queue going idle, so a check made afterwards cannot be
     * answered by the screen that was recreated. The outcome is recorded as `activityRecreation` before any failure is
     * thrown, so a recreation that never happened, or never settled, is in the log too.
     */
    fun recreateAndAwaitResume(testId: String, original: Activity, waitForIdle: () -> Unit): Activity {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val taskId = original.taskId
        val startedAt = SystemClock.elapsedRealtime()
        instrumentation.runOnMainSync { original.recreate() }

        val deadline = startedAt + RECREATION_TIMEOUT_MS
        var recreated = resumedReplacement(original, taskId)
        while (recreated == null && SystemClock.elapsedRealtime() < deadline) {
            SystemClock.sleep(POLL_INTERVAL_MS)
            recreated = resumedReplacement(original, taskId)
        }
        var settled = false
        try {
            if (recreated != null) {
                waitForIdle()
                settled = true
            }
        } finally {
            TestLogging.installed()
                .record(
                    "activityRecreation",
                    mapOf(
                        "testId" to testId,
                        "taskId" to taskId,
                        "verified" to settled,
                        "elapsedMs" to SystemClock.elapsedRealtime() - startedAt,
                    ),
                )
        }
        return checkNotNull(recreated) {
            "No new HomeActivity resumed in task $taskId after recreate() for $testId: ${recreationState(original)}"
        }
    }

    private fun resumedReplacement(original: Activity, taskId: Int): Activity? {
        var replacement: Activity? = null
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            replacement =
                ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).firstOrNull {
                    it is HomeActivity && it !== original && it.taskId == taskId
                }
        }
        return replacement
    }

    private fun recreationState(original: Activity): String {
        var state = ""
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            val monitor = ActivityLifecycleMonitorRegistry.getInstance()
            val resumed = runCatching {
                monitor.getActivitiesInStage(Stage.RESUMED).joinToString {
                    "${it.javaClass.simpleName}#${System.identityHashCode(it).toString(16)}(task ${it.taskId})"
                }
            }
                .getOrElse { "unreadable: ${it.message}" }
            val originalStage = runCatching { monitor.getLifecycleStageOf(original) }.getOrNull()
            state =
                "resumed=[$resumed], originalStage=$originalStage, originalFinishing=${original.isFinishing}, " +
                    "originalDestroyed=${original.isDestroyed}"
        }
        return state
    }

    private fun waitForOrientation(
        testId: String,
        requirement: RequiredOrientation,
        activity: () -> Activity,
    ) {
        val expected =
            when (requirement) {
                RequiredOrientation.PORTRAIT -> Configuration.ORIENTATION_PORTRAIT
                RequiredOrientation.LANDSCAPE -> Configuration.ORIENTATION_LANDSCAPE
                RequiredOrientation.PRESERVE -> return
            }
        val deadline = SystemClock.elapsedRealtime() + ORIENTATION_TIMEOUT_MS
        while (activity().resources.configuration.orientation != expected && SystemClock.elapsedRealtime() < deadline) {
            SystemClock.sleep(POLL_INTERVAL_MS)
        }
        check(activity().resources.configuration.orientation == expected) {
            "Activity orientation did not reach ${requirement.name} for $testId"
        }
    }

    private const val ORIENTATION_TIMEOUT_MS = 5_000L
    private const val RECREATION_TIMEOUT_MS = 10_000L
    private const val POLL_INTERVAL_MS = 50L
}
