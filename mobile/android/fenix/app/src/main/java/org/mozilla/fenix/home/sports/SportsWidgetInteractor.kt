/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.sports

/** Interface for sports widget user interactions on the homepage. */
interface SportsWidgetInteractor {

    /**
     * Called when the user selects the "Matches and Results" menu item of the sports widget.
     *
     * @param view [SportsWidgetView] that a menu item was triggered from.
     */
    fun onSportsWidgetMatchesAndResultsClicked(view: SportsWidgetView)

    /** Called when the user clicks a match in the sports widget. */
    fun onSportsWidgetMatchClicked()

    /**
     * Called when the user selects the "Wallpapers" menu item of the sports widget.
     *
     * @param view [SportsWidgetView] that a menu item was triggered from.
     */
    fun onSportsWidgetWallpapersClicked(view: SportsWidgetView)

    /**
     * Called when the user selects the refresh button on the sports widget.
     *
     * @param source The [LiveMatchRefreshSource] UI element the refresh was requested from.
     */
    fun onSportsWidgetRefreshClicked(source: LiveMatchRefreshSource)

    /**
     * Called when the user selects the "Share" menu item of the sports widget.
     *
     * @param label Label of the visible match card, or null when no match card is shown.
     * @param view [SportsWidgetView] that a menu item was triggered from.
     */
    fun onSportsWidgetShareClicked(label: String?, view: SportsWidgetView)

    /**
     * Called when the user removes the sports widget.
     *
     * @param view [SportsWidgetView] that a menu item was triggered from.
     */
    fun onSportsWidgetRemoveClicked(view: SportsWidgetView)

    /** Called when the user selects the "Full calendar" button on the sports widget. */
    fun onSportsWidgetFullCalendarClicked()

    /** Called when the sports widget is shown on the homepage. */
    fun onSportsWidgetShown()

    /** Called when the sports widget onboarding is shown on the homepage. */
    fun onSportsWidgetOnboardingShown()

    /** Called when the sports widget get started button is clicked. */
    fun onSportsWidgetGetStartedClicked()

    /** Called when the sports widget onboarding is closed. */
    fun onSportsWidgetOnboardingCloseClicked()
}
