/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.sports

import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.appstate.AppAction.SportsWidgetAction
import org.mozilla.fenix.components.appstate.AppState
import org.mozilla.fenix.utils.Settings

/**
 * [Middleware] that records when the user becomes eligible for the sports widget to be on by default, and fetches the
 * matches when this turns the widget on.
 *
 * @param settings [Settings] used to record the eligibility and read whether the widget should be shown.
 */
class SportsWidgetDefaultVisibilityMiddleware(private val settings: Settings) : Middleware<AppState, AppAction> {

    override fun invoke(
        store: Store<AppState, AppAction>,
        next: (AppAction) -> Unit,
        action: AppAction,
    ) {
        next(action)

        when (action) {
            is AppAction.AppLifecycleAction.StartAction ->
                if (settings.currentWallpaperName == WREXHAM_HOME_WALLPAPER_NAME) recordDefaultOn(store)

            is SportsWidgetAction.RegionChanged -> if (action.isInDefaultOnRegion) recordDefaultOn(store)

            is AppAction.WallpaperAction.UpdateCurrentWallpaper ->
                if (action.wallpaper.name == WREXHAM_HOME_WALLPAPER_NAME) recordDefaultOn(store)

            else -> Unit
        }
    }

    private fun recordDefaultOn(store: Store<AppState, AppAction>) {
        if (!settings.isWrexhamWidgetDefaultOn) {
            if (settings.showHomepageWrexhamWidget) {
                settings.shouldShowWrexhamWidgetOnboarding = false
            }

            settings.isWrexhamWidgetDefaultOn = true

            store.dispatch(SportsWidgetAction.VisibilityChanged(isVisible = settings.showHomepageWrexhamWidget))
            if (settings.showHomepageWrexhamWidget) {
                store.dispatch(SportsWidgetAction.FetchMatches)
            }

            store.dispatch(
                SportsWidgetAction.OnboardingVisibilityChanged(
                    shouldShowOnboarding = settings.shouldShowWrexhamWidgetOnboarding
                )
            )
        }
    }
}
