/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.sports

import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.support.test.middleware.CaptureActionsMiddleware
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.appstate.AppAction.SportsWidgetAction
import org.mozilla.fenix.components.appstate.AppState
import org.mozilla.fenix.components.appstate.sports.SportsWidgetState
import org.mozilla.fenix.utils.Settings
import org.mozilla.fenix.wallpapers.Wallpaper

@RunWith(AndroidJUnit4::class)
class SportsWidgetDefaultVisibilityMiddlewareTest {

    private val wrexhamWallpaper = Wallpaper.Gradient.copy(name = WREXHAM_HOME_WALLPAPER_NAME)
    private val captureMiddleware = CaptureActionsMiddleware<AppState, AppAction>()

    private lateinit var settings: Settings

    @Before
    fun setUp() {
        settings = Settings(testContext)
    }

    @Test
    fun `GIVEN the user should not see the widget by default WHEN the user enters a sports widget default region THEN record the eligibility and show the widget`() {
        settings.isWrexhamWidgetDefaultOn = false
        val store = createStore()

        store.dispatch(SportsWidgetAction.RegionChanged(isInDefaultOnRegion = true))

        assertTrue(store.state.sportsWidgetState.isVisible)
        assertTrue(store.state.sportsWidgetState.shouldShowOnboarding)
        assertTrue(settings.isWrexhamWidgetDefaultOn)
        assertTrue(settings.showHomepageWrexhamWidget)
        assertTrue(settings.shouldShowWrexhamWidgetOnboarding)
    }

    @Test
    fun `GIVEN the user should not see the widget by default WHEN the user enters a default-on region THEN fetch the matches`() {
        settings.isWrexhamWidgetDefaultOn = false
        val store = createStore()

        store.dispatch(SportsWidgetAction.RegionChanged(isInDefaultOnRegion = true))

        captureMiddleware.assertFirstAction(SportsWidgetAction.FetchMatches::class)
    }

    @Test
    fun `GIVEN the user should not see the widget by default WHEN the Wrexham wallpaper is set THEN record the eligibility and show the widget`() {
        settings.isWrexhamWidgetDefaultOn = false
        val store = createStore()

        store.dispatch(AppAction.WallpaperAction.UpdateCurrentWallpaper(wrexhamWallpaper))

        assertTrue(store.state.sportsWidgetState.isVisible)
        assertTrue(store.state.sportsWidgetState.shouldShowOnboarding)
        assertTrue(settings.isWrexhamWidgetDefaultOn)
        assertTrue(settings.showHomepageWrexhamWidget)
        assertTrue(settings.shouldShowWrexhamWidgetOnboarding)
    }

    @Test
    fun `GIVEN the user is not in a default-on region and has not set the Wrexham wallpaper WHEN the app starts THEN do not record the eligibility`() {
        val store = createStore()

        store.dispatch(AppAction.AppLifecycleAction.StartAction)

        assertFalse(store.state.sportsWidgetState.isVisible)
        assertFalse(store.state.sportsWidgetState.shouldShowOnboarding)
        assertFalse(settings.isWrexhamWidgetDefaultOn)
        captureMiddleware.assertNotDispatched(SportsWidgetAction.VisibilityChanged::class)
    }

    @Test
    fun `GIVEN the user has already been recorded as eligible WHEN the user enters a default-on region THEN keep the widget shown`() {
        settings.isWrexhamWidgetDefaultOn = true
        val store = createStore()

        store.dispatch(SportsWidgetAction.RegionChanged(isInDefaultOnRegion = true))

        assertTrue(store.state.sportsWidgetState.isVisible)
        assertTrue(store.state.sportsWidgetState.shouldShowOnboarding)
        assertTrue(settings.isWrexhamWidgetDefaultOn)
        assertTrue(settings.showHomepageWrexhamWidget)
        assertTrue(settings.shouldShowWrexhamWidgetOnboarding)
    }

    @Test
    fun `GIVEN the Wrexham wallpaper is set WHEN the app starts THEN record the eligibility and show the widget`() {
        settings.currentWallpaperName = WREXHAM_HOME_WALLPAPER_NAME
        val store = createStore()

        store.dispatch(AppAction.AppLifecycleAction.StartAction)

        assertTrue(store.state.sportsWidgetState.isVisible)
        assertTrue(store.state.sportsWidgetState.shouldShowOnboarding)
        assertTrue(settings.isWrexhamWidgetDefaultOn)
        assertTrue(settings.showHomepageWrexhamWidget)
        assertTrue(settings.shouldShowWrexhamWidgetOnboarding)
    }

    @Test
    fun `GIVEN the user has hidden the widget WHEN the user becomes eligible THEN keep the widget hidden`() {
        settings.showHomepageWrexhamWidget = false
        settings.shouldShowWrexhamWidgetOnboarding = false
        val store = createStore()

        store.dispatch(SportsWidgetAction.RegionChanged(isInDefaultOnRegion = true))

        assertFalse(store.state.sportsWidgetState.isVisible)
        assertFalse(store.state.sportsWidgetState.shouldShowOnboarding)
        assertTrue(settings.isWrexhamWidgetDefaultOn)
        assertFalse(settings.showHomepageWrexhamWidget)
        assertFalse(settings.shouldShowWrexhamWidgetOnboarding)
        captureMiddleware.assertNotDispatched(SportsWidgetAction.FetchMatches::class)
    }

    @Test
    fun `GIVEN the user is already in a default-on region WHEN the user is still in a default-on region THEN do not dispatch the visibility again`() {
        settings.isWrexhamWidgetDefaultOn = true
        val store = createStore()

        store.dispatch(AppAction.AppLifecycleAction.StartAction)
        store.dispatch(SportsWidgetAction.RegionChanged(isInDefaultOnRegion = true))
        store.dispatch(AppAction.WallpaperAction.UpdateCurrentWallpaper(wrexhamWallpaper))

        captureMiddleware.assertNotDispatched(SportsWidgetAction.VisibilityChanged::class)
        captureMiddleware.assertNotDispatched(SportsWidgetAction.FetchMatches::class)
    }

    @Test
    fun `GIVEN the user was in a default-on region and had the Wrexham wallpaper set WHEN the user leaves the region and unsets the Wrexham wallpaper THEN keep the widget shown`() {
        settings.isWrexhamWidgetDefaultOn = true
        val store = createStore(initialState = SportsWidgetState(isVisible = true, shouldShowOnboarding = true))

        store.dispatch(SportsWidgetAction.RegionChanged(isInDefaultOnRegion = false))
        store.dispatch(AppAction.WallpaperAction.UpdateCurrentWallpaper(Wallpaper.Gradient))

        assertTrue(settings.isWrexhamWidgetDefaultOn)
        assertTrue(settings.showHomepageWrexhamWidget)
        assertTrue(settings.shouldShowWrexhamWidgetOnboarding)
        assertTrue(store.state.sportsWidgetState.isVisible)
        assertTrue(store.state.sportsWidgetState.shouldShowOnboarding)
    }

    @Test
    fun `GIVEN the user set the Wrexham wallpaper WHEN the user sets a different wallpaper THEN keep showing the widget and the onboarding`() {
        val store = createStore()

        store.dispatch(AppAction.WallpaperAction.UpdateCurrentWallpaper(wrexhamWallpaper))
        store.dispatch(AppAction.WallpaperAction.UpdateCurrentWallpaper(Wallpaper.Gradient))

        assertTrue(store.state.sportsWidgetState.isVisible)
        assertTrue(store.state.sportsWidgetState.shouldShowOnboarding)
    }

    @Test
    fun `GIVEN the user entered a default-on region WHEN the user leaves the region THEN keep showing the widget and the onboarding`() {
        val store = createStore()

        store.dispatch(SportsWidgetAction.RegionChanged(isInDefaultOnRegion = true))
        store.dispatch(SportsWidgetAction.RegionChanged(isInDefaultOnRegion = false))

        assertTrue(store.state.sportsWidgetState.isVisible)
        assertTrue(store.state.sportsWidgetState.shouldShowOnboarding)
    }

    @Test
    fun `GIVEN the user has dismissed the onboarding WHEN the user entered a default-on region THEN keep the onboarding dismissed`() {
        settings.shouldShowWrexhamWidgetOnboarding = false
        val store = createStore()

        store.dispatch(SportsWidgetAction.RegionChanged(isInDefaultOnRegion = true))

        assertTrue(store.state.sportsWidgetState.isVisible)
        assertFalse(store.state.sportsWidgetState.shouldShowOnboarding)
    }

    @Test
    fun `GIVEN the user turned the widget on before becoming eligible WHEN the user enters a default-on region THEN keep the widget shown without the onboarding`() {
        settings.showHomepageWrexhamWidget = true
        val store = createStore()

        store.dispatch(SportsWidgetAction.RegionChanged(isInDefaultOnRegion = true))

        assertTrue(store.state.sportsWidgetState.isVisible)
        assertFalse(store.state.sportsWidgetState.shouldShowOnboarding)
        assertTrue(settings.isWrexhamWidgetDefaultOn)
        assertTrue(settings.showHomepageWrexhamWidget)
        assertFalse(settings.shouldShowWrexhamWidgetOnboarding)
    }

    @Test
    fun `GIVEN the user turned the widget on before becoming eligible WHEN the Wrexham wallpaper is set THEN keep the widget shown without the onboarding`() {
        settings.showHomepageWrexhamWidget = true
        val store = createStore()

        store.dispatch(AppAction.WallpaperAction.UpdateCurrentWallpaper(wrexhamWallpaper))

        assertTrue(store.state.sportsWidgetState.isVisible)
        assertFalse(store.state.sportsWidgetState.shouldShowOnboarding)
        assertTrue(settings.isWrexhamWidgetDefaultOn)
        assertTrue(settings.showHomepageWrexhamWidget)
        assertFalse(settings.shouldShowWrexhamWidgetOnboarding)
    }

    @Test
    fun `WHEN the user is not eligible THEN do not record the eligibility or show the widget`() {
        settings.isWrexhamWidgetDefaultOn = false
        val store = createStore()

        store.dispatch(AppAction.AppLifecycleAction.StartAction)
        store.dispatch(SportsWidgetAction.RegionChanged(isInDefaultOnRegion = false))
        store.dispatch(AppAction.WallpaperAction.UpdateCurrentWallpaper(Wallpaper.Gradient))

        assertFalse(settings.isWrexhamWidgetDefaultOn)
        assertFalse(settings.showHomepageWrexhamWidget)
        assertFalse(settings.shouldShowWrexhamWidgetOnboarding)
        assertFalse(store.state.sportsWidgetState.isVisible)
        assertFalse(store.state.sportsWidgetState.shouldShowOnboarding)
    }

    private fun createStore(
        initialState: SportsWidgetState =
            SportsWidgetState(
                isVisible = settings.showHomepageWrexhamWidget,
                shouldShowOnboarding = settings.shouldShowWrexhamWidgetOnboarding,
            )
    ) =
        AppStore(
            initialState = AppState(sportsWidgetState = initialState),
            middlewares =
                listOf(
                    captureMiddleware,
                    SportsWidgetDefaultVisibilityMiddleware(settings = settings),
                ),
        )
}
