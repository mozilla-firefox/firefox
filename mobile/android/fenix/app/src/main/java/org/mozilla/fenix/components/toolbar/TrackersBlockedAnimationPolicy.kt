/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.toolbar

import kotlin.time.Duration.Companion.hours
import mozilla.components.support.utils.DateTimeProvider
import mozilla.components.support.utils.DefaultDateTimeProvider
import org.mozilla.fenix.nimbus.TrackersBlockedAnimationMode
import org.mozilla.fenix.utils.Settings

private val FULL_ANIMATION_WINDOW_TIME = 48.hours
private const val NOT_STARTED = -1L

/** The animations that can be shown in the toolbar for the trackers blocked on a page. */
enum class TrackersBlockedAnimationType {
    PILL,
    CHECK,
}

/**
 * Decides which trackers blocked animation should be shown.
 *
 * The full animation is shown until 48 hours after [onAnimationShown] is first called.
 *
 * @param mode Returns the experiment branch of the current user.
 * @param settings The [Settings] storing when an animation was first shown.
 * @param dateTimeProvider The [DateTimeProvider] used to get the current time.
 */
class TrackersBlockedAnimationPolicy(
    private val mode: () -> TrackersBlockedAnimationMode,
    private val settings: Settings,
    private val dateTimeProvider: DateTimeProvider = DefaultDateTimeProvider(),
) {
    /** Returns the animation to show now, or `null` if none should be shown. */
    fun resolve(): TrackersBlockedAnimationType? =
        when (mode()) {
            TrackersBlockedAnimationMode.CONTROL -> null
            TrackersBlockedAnimationMode.FULL_THEN_NONE ->
                TrackersBlockedAnimationType.PILL.takeIf { isFullAnimationTime() }
            TrackersBlockedAnimationMode.FULL_THEN_SUBTLE ->
                if (isFullAnimationTime()) TrackersBlockedAnimationType.PILL else TrackersBlockedAnimationType.CHECK
        }

    /** Call when an animation is shown. The first call starts the 48 hours of the full animation. */
    fun onAnimationShown() {
        if (settings.trackersBlockedAnimationStartTime == NOT_STARTED) {
            settings.trackersBlockedAnimationStartTime = dateTimeProvider.currentTimeMillis()
        }
    }

    private fun isFullAnimationTime(): Boolean {
        val startTime = settings.trackersBlockedAnimationStartTime
        return startTime == NOT_STARTED ||
            dateTimeProvider.currentTimeMillis() - startTime in 0..FULL_ANIMATION_WINDOW_TIME.inWholeMilliseconds
    }
}
