/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.helpers

import android.annotation.SuppressLint
import android.app.Activity
import android.os.SystemClock
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.UiDevice
import org.mozilla.fenix.ui.efficiency.logging.TestLogging

object ActivityStateCleaner {
    private const val REMOVAL_TIMEOUT_MS = 5_000L
    private const val POLL_INTERVAL_MS = 50L

    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val device by lazy { UiDevice.getInstance(instrumentation) }
    private val lifecycleMonitor by lazy { ActivityLifecycleMonitorRegistry.getInstance() }

    // Every stage an activity can be in while still alive. Finishing only the activity handed in is not
    // enough for a custom-tab test: it launches an ExternalAppBrowserActivity in its own task over the
    // HomeActivity, and as that task finishes closing Android resumes the HomeActivity again --- after
    // this cleaner has already run. A resumed HomeActivity with homepage-as-new-tab guarantees at least
    // one tab, so it re-adds an about:home tab right after AppDataCleaner empties the list, and the
    // afterCleanup isolation boundary then samples tabs=1. Finishing all of the app's activities (so none
    // is left resumed to re-create a tab) is what keeps the tab clear that follows from being undone.
    private val LIVE_STAGES =
        listOf(
            Stage.PRE_ON_CREATE,
            Stage.CREATED,
            Stage.STARTED,
            Stage.RESUMED,
            Stage.PAUSED,
            Stage.STOPPED,
            Stage.RESTARTED,
        )

    fun restore(activity: Activity, testId: String) {
        val taskId = activity.taskId
        val startedAt = SystemClock.elapsedRealtime()
        val teardownError = finishAllActivitiesAndTaskUntilGone(taskId)
        val taskPresentAfter = taskPresent(taskId)
        val verified = liveActivities().isEmpty() && !taskPresentAfter

        val taskRemovalRequested = activity.isFinishing || activity.isDestroyed
        try {
            TestLogging.installed()
                .record(
                    "activityCleanup",
                    mapOf(
                        "phase" to "after",
                        "testId" to testId,
                        "taskId" to taskId,
                        "taskRemovalRequested" to taskRemovalRequested,
                        "activityDestroyed" to activity.isDestroyed,
                        "taskPresentAfter" to taskPresentAfter,
                        "verified" to verified,
                        "remainingActivities" to liveActivities().size,
                        "elapsedMs" to SystemClock.elapsedRealtime() - startedAt,
                        "teardownError" to (teardownError?.toString() ?: ""),
                    ),
                )
        } catch (_: Throwable) {}
        if (!verified) {
            throw IllegalStateException(
                "Activity cleanup did not complete after $testId: " +
                    "taskId=$taskId, requested=$taskRemovalRequested, " +
                    "destroyed=${activity.isDestroyed}, taskPresent=$taskPresentAfter, " +
                    "remaining=${liveActivities().size}",
                teardownError,
            )
        }
    }

    /**
     * Finish every live activity of the app and wait, within a single deadline, until none remain and the task is gone.
     *
     * A single pass is not enough: finishing the activity on top can bring another forward (a HomeActivity behind a
     * closing custom-tab task), so each iteration re-reads the live set and finishes whatever is there. The process
     * launches no activity on its own once all are finishing, so this converges. The lifecycle monitor and `dumpsys`
     * can also disagree for a poll or two --- the monitor can report no live activity while the task is still tearing
     * down --- so both the activity set and the task are polled together until each clears or the deadline passes.
     *
     * Returns the first exception thrown by [Activity.finishAndRemoveTask], or null if none threw; the remaining
     * activities are still finished after one throws, so the caller can attach this to a cleanup failure as its cause.
     */
    private fun finishAllActivitiesAndTaskUntilGone(taskId: Int): Throwable? {
        val deadline = SystemClock.elapsedRealtime() + REMOVAL_TIMEOUT_MS
        var firstError: Throwable? = null
        while (SystemClock.elapsedRealtime() < deadline) {
            if (liveActivities().isEmpty() && !taskPresent(taskId)) return firstError
            instrumentation.runOnMainSync {
                lifecycleLiveActivities().forEach {
                    try {
                        it.finishAndRemoveTask()
                    } catch (e: Throwable) {
                        if (firstError == null) firstError = e
                    }
                }
            }
            device.waitForIdle()
            SystemClock.sleep(POLL_INTERVAL_MS)
        }
        return firstError
    }

    private fun liveActivities(): List<Activity> {
        val activities = mutableListOf<Activity>()
        instrumentation.runOnMainSync { activities += lifecycleLiveActivities() }
        return activities
    }

    /**
     * Class names of every live (not-destroyed) app activity, read on the main thread.
     *
     * Shared with the `activityState` [StateContributor] so the isolation oracle and this cleaner read the same thing
     * rather than drifting apart. No app activity should be alive at either isolation boundary: `afterSetup` is sampled
     * before the test launches its activity, and `afterCleanup` runs once [restore] has finished every activity.
     */
    fun liveActivityNames(): List<String> = liveActivities().map { it.javaClass.name }

    // getActivitiesInStage must be read on the main thread; callers wrap this in runOnMainSync.
    private fun lifecycleLiveActivities(): List<Activity> =
        LIVE_STAGES.flatMap { stage -> lifecycleMonitor.getActivitiesInStage(stage) }
            .filterNot { it.isDestroyed }
            .distinct()

    // No public API to read this device state from a test.
    @SuppressLint("DiscouragedApi")
    private fun taskPresent(taskId: Int): Boolean {
        val dump = device.executeShellCommand("dumpsys activity activities")
        return Regex("""Task\{[^\n]* #$taskId\b""").containsMatchIn(dump)
    }
}
