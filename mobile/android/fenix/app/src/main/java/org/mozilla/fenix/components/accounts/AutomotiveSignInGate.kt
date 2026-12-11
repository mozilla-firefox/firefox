/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.accounts

import androidx.fragment.app.FragmentActivity
import mozilla.components.concept.sync.FxAEntryPoint
import org.mozilla.fenix.R
import org.mozilla.fenix.settings.biometric.AutomotiveSensitiveDataAuthenticator
import org.mozilla.fenix.settings.biometric.DefaultAutomotiveSensitiveDataAuthenticator

/**
 * Requires the user to pass the [automotiveAuthenticator] check before beginning a Mozilla account authentication flow
 * through [authFeature], as signing in syncs passwords and credit cards to the car on Android Automotive OS. A flow
 * that is blocked by the check does not begin. On other devices, flows begin right away.
 *
 * @param authFeature The [EntrypointTrackingAuthFeature] that begins the authentication flows.
 * @param automotiveAuthenticator The authentication check required before signing in on Android Automotive OS.
 */
class AutomotiveSignInGate(
    private val authFeature: EntrypointTrackingAuthFeature,
    private val automotiveAuthenticator: AutomotiveSensitiveDataAuthenticator =
        DefaultAutomotiveSensitiveDataAuthenticator(),
) {
    /**
     * Invokes `onBlocked` instead of beginning the flow when the [automotiveAuthenticator] check blocks it.
     *
     * @see EntrypointTrackingAuthFeature.beginAuthentication
     */
    fun beginAuthentication(
        activity: FragmentActivity,
        entrypoint: FxAEntryPoint,
        service: String,
        scopes: Set<String> = emptySet(),
        onBlocked: () -> Unit = {},
    ) {
        whenAuthenticated(activity, onBlocked) {
            authFeature.beginAuthentication(activity, entrypoint, service, scopes)
        }
    }

    /** @see EntrypointTrackingAuthFeature.beginPairingAuthentication */
    fun beginPairingAuthentication(
        activity: FragmentActivity,
        pairingUrl: String,
        entrypoint: FxAEntryPoint,
        service: String,
        scopes: Set<String> = emptySet(),
    ) {
        whenAuthenticated(activity, onBlocked = {}) {
            authFeature.beginPairingAuthentication(activity, pairingUrl, entrypoint, service, scopes)
        }
    }

    private fun whenAuthenticated(activity: FragmentActivity, onBlocked: () -> Unit, block: () -> Unit) {
        automotiveAuthenticator.authenticate(
            activity = activity,
            title = activity.getString(R.string.automotive_authentication_sign_in_prompt_title),
            onAuthenticated = block,
            onBlocked = onBlocked,
        )
    }
}
