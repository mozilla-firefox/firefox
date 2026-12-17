/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.appstate.sports

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mozilla.fenix.components.appstate.AppAction.SportsWidgetAction
import org.mozilla.fenix.components.appstate.AppState
import org.mozilla.fenix.home.sports.SportCardErrorState
import org.mozilla.fenix.home.sports.fake.FakeMatchCardScenario

class SportsWidgetReducerTest {
    @Test
    fun `GIVEN isVisible is false WHEN VisibilityChanged is dispatched with true THEN isVisible is true`() {
        val updatedState = SportsWidgetReducer.reduce(AppState(), SportsWidgetAction.VisibilityChanged(true))

        assertTrue(updatedState.sportsWidgetState.isVisible)
    }

    @Test
    fun `GIVEN isHomepageInForeground is false WHEN HomepageForegroundChanged is dispatched THEN isHomepageInForeground is true`() {
        val updatedState = SportsWidgetReducer.reduce(AppState(), SportsWidgetAction.HomepageForegroundChanged(true))

        assertTrue(updatedState.sportsWidgetState.isHomepageInForeground)
    }

    @Test
    fun `GIVEN errorState is set WHEN MatchCardsUpdated is dispatched THEN matchCards is set and errorState is cleared`() {
        val initialState = AppState(sportsWidgetState = SportsWidgetState(errorState = SportCardErrorState.LoadFailed))
        val matchCards = FakeMatchCardScenario.Live.build()

        val updatedState = SportsWidgetReducer.reduce(initialState, SportsWidgetAction.MatchCardsUpdated(matchCards))

        assertEquals(matchCards, updatedState.sportsWidgetState.matchCards)
        assertNull(updatedState.sportsWidgetState.errorState)
    }

    @Test
    fun `GIVEN matchCards is set WHEN ErrorStateChanged is dispatched THEN errorState is set and matchCards is preserved`() {
        val matchCards = FakeMatchCardScenario.Live.build()
        val initialState = AppState(sportsWidgetState = SportsWidgetState(matchCards = matchCards))

        val updatedState =
            SportsWidgetReducer.reduce(
                initialState,
                SportsWidgetAction.ErrorStateChanged(SportCardErrorState.ConnectionInterrupted),
            )

        assertEquals(SportCardErrorState.ConnectionInterrupted, updatedState.sportsWidgetState.errorState)
        assertEquals(matchCards, updatedState.sportsWidgetState.matchCards)
    }

    @Test
    fun `GIVEN onboarding has not been dismissed yet and user is in onboarding region WHEN OnboardingDismissed is dispatched THEN don't show onboarding`() {
        val initialState =
            AppState(sportsWidgetState = SportsWidgetState(hasDismissedOnboarding = false, isInOnboardingRegion = true))

        val updatedState = SportsWidgetReducer.reduce(initialState, SportsWidgetAction.OnboardingDismissed)

        assertTrue(updatedState.sportsWidgetState.hasDismissedOnboarding)
        assertFalse(updatedState.sportsWidgetState.shouldShowOnboarding)
    }

    @Test
    fun `GIVEN onboarding has been dismissed and user is in onboarding region WHEN OnboardingDismissed is dispatched THEN don't show onboarding`() {
        val initialState =
            AppState(sportsWidgetState = SportsWidgetState(hasDismissedOnboarding = true, isInOnboardingRegion = true))

        assertTrue(initialState.sportsWidgetState.hasDismissedOnboarding)
        assertFalse(initialState.sportsWidgetState.shouldShowOnboarding)

        val updatedState = SportsWidgetReducer.reduce(initialState, SportsWidgetAction.OnboardingDismissed)

        assertTrue(updatedState.sportsWidgetState.hasDismissedOnboarding)
        assertFalse(updatedState.sportsWidgetState.shouldShowOnboarding)
    }

    @Test
    fun `GIVEN onboarding has been dismissed and user is not in onboarding region WHEN user enters onboarding region THEN don't show onboarding`() {
        val initialState =
            AppState(sportsWidgetState = SportsWidgetState(hasDismissedOnboarding = true, isInOnboardingRegion = false))

        val updatedState = SportsWidgetReducer.reduce(initialState, SportsWidgetAction.RegionChanged(true))

        assertTrue(updatedState.sportsWidgetState.isInOnboardingRegion)
        assertFalse(updatedState.sportsWidgetState.shouldShowOnboarding)
    }

    @Test
    fun `GIVEN onboarding has not been dismissed and user is not in onboarding region WHEN user enters onboarding region THEN show onboarding`() {
        val initialState =
            AppState(
                sportsWidgetState = SportsWidgetState(hasDismissedOnboarding = false, isInOnboardingRegion = false)
            )

        val updatedState = SportsWidgetReducer.reduce(initialState, SportsWidgetAction.RegionChanged(true))

        assertTrue(updatedState.sportsWidgetState.isInOnboardingRegion)
        assertTrue(updatedState.sportsWidgetState.shouldShowOnboarding)
    }

    @Test
    fun `GIVEN onboarding has not been dismissed and user is in onboarding region WHEN user leaves onboarding region THEN don't show onboarding`() {
        val initialState =
            AppState(sportsWidgetState = SportsWidgetState(hasDismissedOnboarding = false, isInOnboardingRegion = true))

        val updatedState = SportsWidgetReducer.reduce(initialState, SportsWidgetAction.RegionChanged(false))

        assertFalse(updatedState.sportsWidgetState.isInOnboardingRegion)
        assertFalse(updatedState.sportsWidgetState.shouldShowOnboarding)
    }

    @Test
    fun `WHEN onboarding has not been dismissed, user is not in onboarding region, and has Wrexham wallpaper set THEN show onboarding`() {
        val state =
            AppState(
                sportsWidgetState =
                    SportsWidgetState(
                        hasDismissedOnboarding = false,
                        isInOnboardingRegion = false,
                        isWrexhamWallpaperSet = true,
                    )
            )

        assertTrue(state.sportsWidgetState.shouldShowOnboarding)
    }

    @Test
    fun `WHEN onboarding has been dismissed, user is not in onboarding region, and has Wrexham wallpaper set THEN don't show onboarding`() {
        val state =
            AppState(
                sportsWidgetState =
                    SportsWidgetState(
                        hasDismissedOnboarding = true,
                        isInOnboardingRegion = false,
                        isWrexhamWallpaperSet = true,
                    )
            )

        assertFalse(state.sportsWidgetState.shouldShowOnboarding)
    }

    @Test
    fun `GIVEN isDebugToolVisible is false WHEN DebugToolVisibilityChanged is dispatched with true THEN isDebugToolVisible is true`() {
        val updatedState = SportsWidgetReducer.reduce(AppState(), SportsWidgetAction.DebugToolVisibilityChanged(true))

        assertTrue(updatedState.sportsWidgetState.isDebugToolVisible)
    }

    @Test
    fun `GIVEN isVisible is true and there are no matchCards or errorState WHEN isShown is checked THEN isShown is false`() {
        val state = SportsWidgetState(isVisible = true)

        assertFalse(state.isShown)
    }

    @Test
    fun `GIVEN isVisible is true and matchCards is set WHEN isShown is checked THEN isShown is true`() {
        val state =
            SportsWidgetState(
                isVisible = true,
                matchCards = FakeMatchCardScenario.Live.build(),
            )

        assertTrue(state.isShown)
    }

    @Test
    fun `GIVEN isVisible is true and errorState is set WHEN isShown is checked THEN isShown is true`() {
        val state =
            SportsWidgetState(
                isVisible = true,
                errorState = SportCardErrorState.LoadFailed,
            )

        assertTrue(state.isShown)
    }

    @Test
    fun `GIVEN isVisible is false and matchCards is set WHEN isShown is checked THEN isShown is false`() {
        val state =
            SportsWidgetState(
                isVisible = false,
                matchCards = FakeMatchCardScenario.Live.build(),
            )

        assertFalse(state.isShown)
    }
}
