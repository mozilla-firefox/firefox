/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.accounts

import androidx.fragment.app.FragmentActivity
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import io.mockk.verifyOrder
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.mozilla.fenix.R
import org.mozilla.fenix.settings.biometric.AutomotiveSensitiveDataAuthenticator

class AutomotiveSignInGateTest {

    private val activity: FragmentActivity = mockk()
    private val authFeature: EntrypointTrackingAuthFeature = mockk(relaxed = true)
    private val automotiveAuthenticator: AutomotiveSensitiveDataAuthenticator = mockk()
    private val gate = AutomotiveSignInGate(authFeature, automotiveAuthenticator)

    @Before
    fun setup() {
        every { activity.getString(R.string.automotive_authentication_sign_in_prompt_title) } returns PROMPT_TITLE
        authenticationSucceeds()
    }

    @Test
    fun `GIVEN the automotive check passes WHEN beginning an authentication THEN the check runs before the flow begins`() {
        var blocked = false

        beginAuthentication(onBlocked = { blocked = true })

        verifyOrder {
            automotiveAuthenticator.authenticate(activity, PROMPT_TITLE, any(), any())
            authFeature.beginAuthentication(
                context = activity,
                entrypoint = FenixFxAEntryPoint.NewUserOnboarding,
                service = "sync",
                scopes = setOf("profile"),
            )
        }
        assertFalse(blocked)
    }

    @Test
    fun `GIVEN the automotive check passes WHEN beginning a pairing authentication THEN the check runs before the flow begins`() {
        beginPairingAuthentication()

        verifyOrder {
            automotiveAuthenticator.authenticate(activity, PROMPT_TITLE, any(), any())
            authFeature.beginPairingAuthentication(
                context = activity,
                pairingUrl = PAIRING_URL,
                entrypoint = FenixFxAEntryPoint.SettingsMenu,
                service = "sync",
                scopes = setOf("profile"),
            )
        }
    }

    @Test
    fun `GIVEN the automotive check is blocked WHEN beginning an authentication THEN the flow does not begin`() {
        authenticationIsBlocked()
        var blocked = false

        beginAuthentication(onBlocked = { blocked = true })

        assertTrue(blocked)
        verify(exactly = 0) { authFeature.beginAuthentication(any(), any(), any(), any()) }
    }

    @Test
    fun `GIVEN the automotive check is blocked WHEN beginning a pairing authentication THEN the flow does not begin`() {
        authenticationIsBlocked()

        beginPairingAuthentication()

        verify(exactly = 0) { authFeature.beginPairingAuthentication(any(), any(), any(), any(), any()) }
    }

    private fun beginAuthentication(onBlocked: () -> Unit = {}) {
        gate.beginAuthentication(
            activity = activity,
            entrypoint = FenixFxAEntryPoint.NewUserOnboarding,
            service = "sync",
            scopes = setOf("profile"),
            onBlocked = onBlocked,
        )
    }

    private fun beginPairingAuthentication() {
        gate.beginPairingAuthentication(
            activity = activity,
            pairingUrl = PAIRING_URL,
            entrypoint = FenixFxAEntryPoint.SettingsMenu,
            service = "sync",
            scopes = setOf("profile"),
        )
    }

    private fun authenticationSucceeds() {
        every { automotiveAuthenticator.authenticate(any(), any(), any(), any()) } answers
            {
                thirdArg<() -> Unit>().invoke()
            }
    }

    private fun authenticationIsBlocked() {
        every { automotiveAuthenticator.authenticate(any(), any(), any(), any()) } answers
            {
                arg<() -> Unit>(3).invoke()
            }
    }

    private companion object {
        const val PROMPT_TITLE = "Unlock to sign in"
        const val PAIRING_URL = "https://accounts.firefox.com/pair#channel_id=1"
    }
}
