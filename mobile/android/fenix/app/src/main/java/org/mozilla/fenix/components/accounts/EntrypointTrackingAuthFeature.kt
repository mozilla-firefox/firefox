/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.accounts

import androidx.fragment.app.FragmentActivity
import mozilla.components.concept.sync.FxAEntryPoint
import mozilla.components.feature.accounts.FirefoxAccountsAuthFeature
import org.mozilla.fenix.R
import org.mozilla.fenix.settings.biometric.AutomotiveSensitiveDataAuthenticator
import org.mozilla.fenix.settings.biometric.DefaultAutomotiveSensitiveDataAuthenticator
import org.mozilla.fenix.utils.Settings

/**
 * Begins authentication flows through [feature] and stores the entrypoint of the latest flow in
 * [Settings.lastAuthFlowEntrypoint] so that the sign-in can be attributed to it.
 *
 * On Android Automotive OS, signing in syncs passwords and credit cards, so the user has to pass the
 * [automotiveAuthenticator] check before a flow begins. A flow that is blocked by the check does not begin.
 *
 * @param feature The [FirefoxAccountsAuthFeature] that begins the authentication flows.
 * @param settings The [Settings] in which the entrypoint is stored.
 * @param automotiveAuthenticator The authentication check required before signing in on Android Automotive OS.
 */
class EntrypointTrackingAuthFeature(
    private val feature: FirefoxAccountsAuthFeature,
    private val settings: Settings,
    private val automotiveAuthenticator: AutomotiveSensitiveDataAuthenticator =
        DefaultAutomotiveSensitiveDataAuthenticator(),
) {
    /**
     * Invokes `onBlocked` instead of beginning the flow when the [automotiveAuthenticator] check blocks it.
     *
     * @see FirefoxAccountsAuthFeature.beginAuthentication
     */
    fun beginAuthentication(
        activity: FragmentActivity,
        entrypoint: FxAEntryPoint,
        service: String,
        scopes: Set<String> = emptySet(),
        onBlocked: () -> Unit = {},
    ) {
        whenAuthenticated(activity, onBlocked) {
            settings.lastAuthFlowEntrypoint = entrypoint.entryName
            feature.beginAuthentication(activity, entrypoint, service, scopes)
        }
    }

    /** @see FirefoxAccountsAuthFeature.beginPairingAuthentication */
    fun beginPairingAuthentication(
        activity: FragmentActivity,
        pairingUrl: String,
        entrypoint: FxAEntryPoint,
        service: String,
        scopes: Set<String> = emptySet(),
    ) {
        whenAuthenticated(activity, onBlocked = {}) {
            settings.lastAuthFlowEntrypoint = entrypoint.entryName
            feature.beginPairingAuthentication(activity, pairingUrl, entrypoint, service, scopes)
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
