/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.biometric.ui

import kotlin.time.Duration
import mozilla.components.support.base.android.Clock
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mozilla.fenix.settings.biometric.ui.state.BiometricAuthenticationState
import org.mozilla.fenix.settings.biometric.ui.state.GRACE_PERIOD
import org.mozilla.fenix.settings.biometric.ui.state.SecureScreenAction.AuthenticationFlowAction
import org.mozilla.fenix.settings.biometric.ui.state.SecureScreenAction.GracePeriodAction
import org.mozilla.fenix.settings.biometric.ui.state.SecureScreenAction.LifecycleAction
import org.mozilla.fenix.settings.biometric.ui.state.SecureScreenAction.UnlockScreenAction
import org.mozilla.fenix.settings.biometric.ui.state.SecureScreenState
import org.mozilla.fenix.settings.biometric.ui.state.secureScreenReducer

class SecureScreenReducerTest {

    @After
    fun tearDown() {
        Clock.reset()
    }

    @Test
    fun `WHEN authentication flow starts THEN authentication state is set to in progress`() {
        val result =
            secureScreenReducer(
                state = createState(BiometricAuthenticationState.Inert),
                action = AuthenticationFlowAction.Started,
            )

        assertEquals(
            BiometricAuthenticationState.InProgress,
            result.authenticationState,
        )
    }

    @Test
    fun `WHEN authentication flow succeeds THEN authentication state is set to authorized`() {
        val result =
            secureScreenReducer(
                state = createState(authenticationState = BiometricAuthenticationState.Inert),
                action = AuthenticationFlowAction.Succeeded,
            )

        assertEquals(
            BiometricAuthenticationState.Authorized,
            result.authenticationState,
        )
    }

    @Test
    fun `WHEN authentication flow fails THEN authentication state is set to failed`() {
        val result =
            secureScreenReducer(
                state = createState(authenticationState = BiometricAuthenticationState.Inert),
                action = AuthenticationFlowAction.Failed,
            )

        assertEquals(
            BiometricAuthenticationState.Failed,
            result.authenticationState,
        )
    }

    @Test
    fun `GIVEN previously ready to lock WHEN the lifecycle becomes resumed THEN authentication state is set to in progress`() {
        val result =
            secureScreenReducer(
                state = createState(authenticationState = BiometricAuthenticationState.ReadyToLock),
                action = LifecycleAction.OnResume,
            )

        assertEquals(
            BiometricAuthenticationState.InProgress,
            result.authenticationState,
        )
    }

    @Test
    fun `GIVEN previous state not ready to lock WHEN the lifecycle becomes resumed THEN authentication state is unchanged`() {
        val result =
            secureScreenReducer(
                state = createState(authenticationState = BiometricAuthenticationState.Authorized),
                action = LifecycleAction.OnResume,
            )

        assertEquals(
            BiometricAuthenticationState.Authorized,
            result.authenticationState,
        )
    }

    @Test
    fun `GIVEN previously authorized WHEN the lifecycle becomes paused THEN state is set to ready to lock`() {
        val result =
            secureScreenReducer(
                state = createState(authenticationState = BiometricAuthenticationState.Authorized),
                action = LifecycleAction.OnPause,
            )

        assertEquals(
            BiometricAuthenticationState.ReadyToLock,
            result.authenticationState,
        )
    }

    @Test
    fun `GIVEN grace period is default WHEN lifecycle hits onPause THEN authentication is required immediately`() {
        biometricAuthenticationStates().forEach { authState ->
            val testCurrentTime = 100L
            Clock.delegate = createClock(testCurrentTime)

            val initialState = createState(authenticationState = authState)

            assertEquals(Duration.ZERO, initialState.gracePeriod)
            assertEquals(0, initialState.requireAuthAt)

            val result =
                secureScreenReducer(
                    state = initialState,
                    action = LifecycleAction.OnPause,
                )

            assertEquals(testCurrentTime, result.requireAuthAt)
        }
    }

    @Test
    fun `GIVEN grace period was updated WHEN lifecycle hits onPause THEN authentication will be required after grace period`() {
        val testCurrentTime = 100L
        Clock.delegate = createClock(testCurrentTime)

        biometricAuthenticationStates().forEach { authState ->
            val initialState =
                createState(
                    authenticationState = authState,
                    gracePeriod = GRACE_PERIOD,
                )

            assertEquals(GRACE_PERIOD, initialState.gracePeriod)
            assertEquals(0, initialState.requireAuthAt)

            val result =
                secureScreenReducer(
                    state = initialState,
                    action = LifecycleAction.OnPause,
                )

            assertEquals(testCurrentTime + GRACE_PERIOD.inWholeMilliseconds, result.requireAuthAt)
        }
    }

    @Test
    fun `GIVEN we are ready to lock WHEN lifecycle hits onResume THEN authentication is required after grace period`() {
        var testCurrentTime = 100L
        Clock.delegate = createClock(testCurrentTime)

        val requireAuthAt = testCurrentTime + GRACE_PERIOD.inWholeMilliseconds
        val initialState =
            createState(
                authenticationState = BiometricAuthenticationState.ReadyToLock,
                gracePeriod = GRACE_PERIOD,
                requireAuthAt = requireAuthAt,
            )

        assertEquals(GRACE_PERIOD, initialState.gracePeriod)
        assertEquals(requireAuthAt, initialState.requireAuthAt)

        // testing before the grace period has run out
        testCurrentTime = requireAuthAt - 1
        Clock.delegate = createClock(testCurrentTime)

        var result =
            secureScreenReducer(
                state = initialState,
                action = LifecycleAction.OnResume,
            )

        assertEquals(
            BiometricAuthenticationState.Authorized,
            result.authenticationState,
        )

        // testing after the grace period has run out
        testCurrentTime = requireAuthAt
        Clock.delegate = createClock(testCurrentTime)

        result =
            secureScreenReducer(
                state = initialState,
                action = LifecycleAction.OnResume,
            )

        assertEquals(
            BiometricAuthenticationState.InProgress,
            result.authenticationState,
        )
    }

    @Test
    fun `GIVEN updated grace period WHEN app pauses THEN we account for the grace period2`() {
        val testCurrentTime = 100L
        Clock.delegate = createClock(testCurrentTime)

        val initialState =
            createState(
                authenticationState = BiometricAuthenticationState.Authorized,
                gracePeriod = GRACE_PERIOD,
            )

        assertEquals(0L, initialState.requireAuthAt)

        val result =
            secureScreenReducer(
                state = initialState,
                action = LifecycleAction.OnPause,
            )

        assertEquals(testCurrentTime + GRACE_PERIOD.inWholeMilliseconds, result.requireAuthAt)
    }

    @Test
    fun `GIVEN a previous unauthorized state WHEN the lifecycle becomes paused THEN state remains unchanged`() {
        val result =
            secureScreenReducer(
                state = createState(authenticationState = BiometricAuthenticationState.Inert),
                action = LifecycleAction.OnPause,
            )

        assertEquals(
            BiometricAuthenticationState.Inert,
            result.authenticationState,
        )
    }

    @Test
    fun `GIVEN previous state WHEN the unlock action is received THEN authentication state is set to in progress`() {
        val result =
            secureScreenReducer(
                state = createState(authenticationState = BiometricAuthenticationState.ReadyToLock),
                action = UnlockScreenAction.UnlockTapped,
            )

        assertEquals(
            BiometricAuthenticationState.InProgress,
            result.authenticationState,
        )
    }

    @Test
    fun `WHEN the leave action is received THEN state is set to exit`() {
        val result =
            secureScreenReducer(
                state = createState(authenticationState = BiometricAuthenticationState.Inert),
                action = UnlockScreenAction.LeaveTapped,
            )

        assertTrue(result.shouldExit)
    }

    @Test
    fun `WHEN set grace period action is dispatched THEN the state reflects grace period`() {
        biometricAuthenticationStates().forEach { authState ->
            val initialState = createState(authenticationState = authState)

            assertEquals(Duration.ZERO, initialState.gracePeriod)

            val resultState =
                secureScreenReducer(
                    state = initialState,
                    action = GracePeriodAction.SetGracePeriod,
                )

            assertEquals(GRACE_PERIOD, resultState.gracePeriod)
        }
    }

    @Test
    fun `WHEN reset grace period action is dispatched THEN the state grace period defaults to zero`() {
        biometricAuthenticationStates().forEach { authState ->
            val initialState = createState(authenticationState = authState, gracePeriod = GRACE_PERIOD)

            assertEquals(GRACE_PERIOD, initialState.gracePeriod)

            val result =
                secureScreenReducer(
                    state = initialState,
                    action = GracePeriodAction.ResetGracePeriod,
                )

            assertEquals(Duration.ZERO, result.gracePeriod)
        }
    }

    private fun biometricAuthenticationStates() =
        BiometricAuthenticationState::class.sealedSubclasses.mapNotNull { it.objectInstance }

    private fun createState(
        authenticationState: BiometricAuthenticationState = BiometricAuthenticationState.Inert,
        gracePeriod: Duration = Duration.ZERO,
        requireAuthAt: Long = 0,
    ): SecureScreenState {
        return SecureScreenState(
            authenticationState = authenticationState,
            gracePeriod = gracePeriod,
            requireAuthAt = requireAuthAt,
        )
    }

    internal fun createClock(elapsedRealtime: Long) =
        object : Clock.Delegate {
            override fun elapsedRealtime() = elapsedRealtime
        }
}
