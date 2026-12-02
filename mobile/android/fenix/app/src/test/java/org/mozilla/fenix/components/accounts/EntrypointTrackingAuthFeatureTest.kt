/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.accounts

import androidx.fragment.app.FragmentActivity
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import io.mockk.verifyOrder
import mozilla.components.feature.accounts.FirefoxAccountsAuthFeature
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.mozilla.fenix.R
import org.mozilla.fenix.settings.biometric.AutomotiveSensitiveDataAuthenticator
import org.mozilla.fenix.utils.Settings

class EntrypointTrackingAuthFeatureTest {

    private val activity: FragmentActivity = mockk()
    private val feature: FirefoxAccountsAuthFeature = mockk(relaxed = true)
    private val settings: Settings = mockk(relaxed = true)
    private val automotiveAuthenticator: AutomotiveSensitiveDataAuthenticator = mockk()
    private val authFeature = EntrypointTrackingAuthFeature(feature, settings, automotiveAuthenticator)

    @Before
    fun setup() {
        every { activity.getString(R.string.automotive_authentication_sign_in_prompt_title) } returns PROMPT_TITLE
        authenticationSucceeds()
    }

    @Test
    fun `GIVEN an entrypoint WHEN beginning an authentication THEN the entrypoint is stored before the flow begins`() {
        beginAuthentication()

        verifyOrder {
            settings.lastAuthFlowEntrypoint = "newuser-onboarding"
            feature.beginAuthentication(
                context = activity,
                entrypoint = FenixFxAEntryPoint.NewUserOnboarding,
                service = "sync",
                scopes = setOf("profile"),
            )
        }
    }

    @Test
    fun `GIVEN an entrypoint WHEN beginning a pairing authentication THEN the entrypoint is stored before the flow begins`() {
        beginPairingAuthentication()

        verifyOrder {
            settings.lastAuthFlowEntrypoint = "settings-menu"
            feature.beginPairingAuthentication(
                context = activity,
                pairingUrl = PAIRING_URL,
                entrypoint = FenixFxAEntryPoint.SettingsMenu,
                service = "sync",
                scopes = setOf("profile"),
            )
        }
    }

    @Test
    fun `WHEN beginning an authentication THEN the automotive check runs before the flow begins`() {
        beginAuthentication()

        verifyOrder {
            automotiveAuthenticator.authenticate(activity, PROMPT_TITLE, any(), any())
            feature.beginAuthentication(any(), any(), any(), any())
        }
    }

    @Test
    fun `WHEN beginning a pairing authentication THEN the automotive check runs before the flow begins`() {
        beginPairingAuthentication()

        verifyOrder {
            automotiveAuthenticator.authenticate(activity, PROMPT_TITLE, any(), any())
            feature.beginPairingAuthentication(any(), any(), any(), any(), any())
        }
    }

    @Test
    fun `GIVEN the automotive check is blocked WHEN beginning an authentication THEN the flow does not begin`() {
        authenticationIsBlocked()
        var blocked = false

        beginAuthentication(onBlocked = { blocked = true })

        assertTrue(blocked)
        verify(exactly = 0) { settings.lastAuthFlowEntrypoint = any() }
        verify(exactly = 0) { feature.beginAuthentication(any(), any(), any(), any()) }
    }

    @Test
    fun `GIVEN the automotive check passes WHEN beginning an authentication THEN onBlocked is not invoked`() {
        var blocked = false

        beginAuthentication(onBlocked = { blocked = true })

        assertFalse(blocked)
    }

    @Test
    fun `GIVEN the automotive check is blocked WHEN beginning a pairing authentication THEN the flow does not begin`() {
        authenticationIsBlocked()

        beginPairingAuthentication()

        verify(exactly = 0) { settings.lastAuthFlowEntrypoint = any() }
        verify(exactly = 0) { feature.beginPairingAuthentication(any(), any(), any(), any(), any()) }
    }

    private fun beginAuthentication(onBlocked: () -> Unit = {}) {
        authFeature.beginAuthentication(
            activity = activity,
            entrypoint = FenixFxAEntryPoint.NewUserOnboarding,
            service = "sync",
            scopes = setOf("profile"),
            onBlocked = onBlocked,
        )
    }

    private fun beginPairingAuthentication() {
        authFeature.beginPairingAuthentication(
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
