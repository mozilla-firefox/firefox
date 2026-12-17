/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.appstate.sports

import org.mozilla.fenix.home.sports.MatchCard
import org.mozilla.fenix.home.sports.SportCardErrorState

/**
 * State of the Wrexham widget on the homepage.
 *
 * @property isVisible Whether the user has chosen to show the widget on the homepage.
 * @property matchCards The [MatchCard]s to render or empty when no match data is available.
 * @property errorState The [SportCardErrorState] if the last fetch failed, null otherwise.
 * @property hasDismissedOnboarding Whether the user has dismissed onboarding on the sports widget.
 * @property isInOnboardingRegion Whether the user is in a region that should be onboarded to the sports widget.
 * @property isWrexhamWallpaperSet Whether the user has the Wrexham wallpaper set on the homepage.
 * @property isHomepageInForeground Whether the homepage is displayed and in the foreground.
 * @property isDebugToolVisible Whether the debug tool for adjusting [SportsWidgetState] is displayed on the homepage.
 */
data class SportsWidgetState(
    val isVisible: Boolean = false,
    val matchCards: List<MatchCard> = emptyList(),
    val errorState: SportCardErrorState? = null,
    val hasDismissedOnboarding: Boolean = false,
    val isInOnboardingRegion: Boolean = false,
    val isWrexhamWallpaperSet: Boolean = false,
    val isHomepageInForeground: Boolean = false,
    val isDebugToolVisible: Boolean = false,
) {
    /**
     * Whether the widget should be rendered on the homepage: the user has not hidden the widget, and there is match
     * data or an error to display.
     */
    val isShown: Boolean
        get() = isVisible && (matchCards.isNotEmpty() || errorState != null)

    /** Whether to show the sports widget onboarding. */
    val shouldShowOnboarding: Boolean
        get() = !hasDismissedOnboarding && (isInOnboardingRegion || isWrexhamWallpaperSet)
}
