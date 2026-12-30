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
 * @property matchCards The [MatchCard]s to render or null when match data is still loading.
 * @property errorState The [SportCardErrorState] if the last fetch failed, null otherwise.
 * @property shouldShowOnboarding Whether to show the sports widget onboarding.
 * @property isHomepageInForeground Whether the homepage is displayed and in the foreground.
 * @property isDebugToolVisible Whether the debug tool for adjusting [SportsWidgetState] is displayed on the homepage.
 */
data class SportsWidgetState(
    val isVisible: Boolean = false,
    val matchCards: List<MatchCard>? = null,
    val errorState: SportCardErrorState? = null,
    val shouldShowOnboarding: Boolean = false,
    val isHomepageInForeground: Boolean = false,
    val isDebugToolVisible: Boolean = false,
) {
    /**
     * Whether the widget should be rendered on the homepage: the user has not hidden the widget, and match data has
     * loaded or there is an error to display.
     */
    val isShown: Boolean
        get() = isVisible && (matchCards != null || errorState != null)
}
