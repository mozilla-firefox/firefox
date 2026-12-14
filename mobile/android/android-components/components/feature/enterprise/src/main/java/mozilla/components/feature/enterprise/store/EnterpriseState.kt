/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.store

import kotlinx.serialization.json.JsonObject
import mozilla.components.feature.enterprise.sso.ConsoleConfig
import mozilla.components.feature.enterprise.sso.ConsoleTokens
import mozilla.components.feature.enterprise.sso.SsoCallbackData
import mozilla.components.lib.state.State

/**
 * The state of the enterprise features.
 *
 * @property sso the state of the enterprise SSO session.
 */
data class EnterpriseState(val sso: SsoState = SsoState.SignedOut) : State

/**
 * The state of the enterprise SSO session.
 *
 * The normal order is [SignedOut] → [AwaitingCallback] → [Redeeming] → [SignedIn]. A token refresh goes [SignedIn] →
 * [Refreshing] → [SignedIn]. [Redeeming] and [Refreshing] also make sure that only one network request runs for the
 * one-time token and for the refresh token: the reducer enters them only from the state before, under the store lock.
 * The result of that network request, a cancel or a sign-out leaves them. After a sign-out, the result of a redemption
 * is ignored, but the result of a refresh changes the state to [SignedIn] again.
 */
sealed class SsoState {
    /** No session. */
    data object SignedOut : SsoState()

    /** The SSO login page is open. The client waits for the console callback page. */
    data class AwaitingCallback(val console: ConsoleConfig, val email: String, val loginUrl: String) : SsoState()

    /** The client got the one-time token and exchanges it for session tokens. */
    data class Redeeming(val console: ConsoleConfig, val callback: SsoCallbackData) : SsoState()

    /**
     * The session is active.
     *
     * @property console the console address.
     * @property userId the console user identifier.
     * @property email the email address of the user, if the console sent it.
     * @property tokens the session tokens.
     * @property lastPosture the posture that the client sent with the last token request.
     * @property refreshCount the number of token refreshes in this session.
     */
    data class SignedIn(
        val console: ConsoleConfig,
        val userId: String,
        val email: String?,
        val tokens: ConsoleTokens,
        val lastPosture: JsonObject?,
        val refreshCount: Int,
    ) : SsoState() {
        // The posture is large and is not useful in logs.
        override fun toString(): String =
            "SignedIn(console=${console.origin}, userId=$userId, email=$email, tokens=$tokens, " +
                "refreshCount=$refreshCount)"
    }

    /**
     * The client refreshes the session tokens. The state has no session data: code that needs the session waits until
     * the refresh is complete.
     */
    data object Refreshing : SsoState()

    /**
     * The sign-in or the session failed. The user must sign in again.
     *
     * @property reason a description of the failure, for logs and debug UI.
     * @property type the step that failed.
     */
    data class Failed(val reason: String, val type: FailureType) : SsoState()
}

/** The step of the SSO flow that failed. */
enum class FailureType {
    /** The one-time token redemption failed. */
    SignIn,

    /** The token refresh failed. Desktop Felt also ends the session for all refresh errors. */
    Refresh,
}
