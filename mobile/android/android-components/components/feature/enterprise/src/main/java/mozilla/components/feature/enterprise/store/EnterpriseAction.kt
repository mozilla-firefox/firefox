/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.store

import kotlinx.serialization.json.JsonObject
import mozilla.components.feature.enterprise.sso.ConsoleConfig
import mozilla.components.feature.enterprise.sso.ConsoleTokens
import mozilla.components.feature.enterprise.sso.SsoCallbackData
import mozilla.components.feature.enterprise.sso.mask
import mozilla.components.lib.state.Action

/** The base class of all actions of the [EnterpriseStore]. */
sealed class EnterpriseAction : Action

/**
 * The actions of the enterprise SSO flow. Each action is also an entry in the debug log, so `toString()` must not show
 * secrets.
 */
sealed class SsoAction : EnterpriseAction() {
    /** A sign-in started, and the [loginUrl] is open. */
    data class SignInStarted(
        val console: ConsoleConfig,
        val email: String,
        val loginUrl: String,
    ) : SsoAction()

    /** The user closed the sign-in before it completed. */
    data object SignInCancelled : SsoAction()

    /** A page sent token data, but the data was not accepted. The state does not change. */
    data class CallbackRejected(
        val senderUrl: String,
        val reason: String,
    ) : SsoAction()

    /**
     * The sign-in cannot complete before the callback page is read, for example because the callback reader could not
     * be installed.
     *
     * @property reason a description of the failure, for logs and debug UI.
     */
    data class SignInFailed(val reason: String) : SsoAction()

    /** The callback page of the console sent valid token data. */
    data class CallbackAccepted(val callback: SsoCallbackData) : SsoAction()

    /** The console exchanged the one-time token of [callback] for [tokens]. [posture] is the posture that was sent. */
    data class TokensIssued(
        val callback: SsoCallbackData,
        val tokens: ConsoleTokens,
        val posture: JsonObject,
    ) : SsoAction() {
        override fun toString(): String = "TokensIssued(userId=${callback.userId}, tokens=$tokens)"
    }

    /**
     * The network request of the step in [type] failed. Only the middleware sends it, as the result of the request.
     *
     * @property reason a description of the failure, for logs and debug UI.
     * @property type the step that failed.
     */
    data class Failed(val reason: String, val type: FailureType) : SsoAction()

    /**
     * A caller needs new tokens because [staleAccessToken] expires soon or the console refused it. The refresh starts
     * only if the session still has this access token, so a caller that comes after a refresh does not start another.
     */
    data class RefreshRequested(val staleAccessToken: String) : SsoAction() {
        override fun toString(): String = "RefreshRequested(staleAccessToken=${mask(staleAccessToken)})"
    }

    /**
     * The refresh completed. [session] is the session with the new tokens. The reducer applies it in all states, also
     * after a sign-out.
     */
    data class TokensRefreshed(val session: SsoState.SignedIn) : SsoAction()

    /** An authenticated console call completed with HTTP [status]. The state does not change. */
    data class ConsoleCallCompleted(
        val method: String,
        val path: String,
        val status: Int,
    ) : SsoAction()

    /** The session ended. [logoutStatus] is the HTTP status of the console sign-out, or null if it was not sent. */
    data class SignOutCompleted(val logoutStatus: Int?) : SsoAction()
}
