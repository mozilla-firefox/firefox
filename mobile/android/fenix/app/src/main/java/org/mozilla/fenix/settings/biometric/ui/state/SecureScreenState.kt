/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.biometric.ui.state

import kotlin.time.Duration
import mozilla.components.lib.state.State

/**
 * Represents the state of the authentication process for accessing a secure screen.
 *
 * @property authenticationState The current state of the authentication process.
 * @property gracePeriod Optional grace period before locking the screen, if the user is expected to perform an action
 *   outside the app, e.g. select a file for import.
 * @property requireAuthAt A timestamp from which authentication will be required.
 * @property shouldExit `true` if the authentication process should be exited.
 */
data class SecureScreenState(
    val authenticationState: BiometricAuthenticationState = BiometricAuthenticationState.Inert,
    val gracePeriod: Duration = Duration.ZERO,
    val requireAuthAt: Long = 0,
    val shouldExit: Boolean = false,
) : State {

    companion object {
        val Initial = SecureScreenState()
    }
}
