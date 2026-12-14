/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import java.io.IOException
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.JsonObject
import mozilla.components.feature.enterprise.store.EnterpriseAction
import mozilla.components.feature.enterprise.store.EnterpriseState
import mozilla.components.feature.enterprise.store.SsoAction
import mozilla.components.feature.enterprise.store.SsoState
import mozilla.components.lib.state.Store
import mozilla.components.support.base.log.logger.Logger

/**
 * The use cases of the enterprise SSO flow of desktop Felt:
 *
 * 1. [beginSignIn] gives the console SSO login URL. The application opens it in an engine session that has
 *    [EnterpriseSsoCallbackFeature] attached.
 * 2. The console sends the user to the identity provider and then to the callback page. The callback feature reads the
 *    one-time token and calls [onCallbackPage].
 * 3. `EnterpriseSsoMiddleware` exchanges the one-time token and the device posture for session tokens.
 * 4. [accessToken] and [callConsole] give a valid access token. They refresh the tokens before they expire.
 *
 * The state is in [store]. The tokens are kept in memory only, as in desktop Felt.
 *
 * @param store the store. It must have `EnterpriseSsoMiddleware`, which sends the token requests.
 * @param clientFactory makes a [ConsoleClient] for a console address.
 * @param deviceId gives the device identifier.
 * @param clock gives the current time in milliseconds.
 * @param refreshMarginMillis the client refreshes the tokens when they expire in less than this time.
 */
class EnterpriseSsoUseCases(
    private val store: Store<EnterpriseState, EnterpriseAction>,
    private val clientFactory: (ConsoleConfig) -> ConsoleClient,
    private val deviceId: () -> String,
    private val clock: () -> Long = System::currentTimeMillis,
    private val refreshMarginMillis: Long = DEFAULT_REFRESH_MARGIN_MILLIS,
) {
    private val logger = Logger("EnterpriseSso")

    /** The identifier that this device sends to the console. */
    val deviceIdentifier: String
        get() = deviceId()

    /**
     * Starts a sign-in and returns the SSO login URL to open. A session that is active is discarded.
     *
     * @param console the console address.
     * @param email the email address of the user.
     * @throws IllegalStateException if a token redemption or a token refresh is in progress.
     */
    fun beginSignIn(console: ConsoleConfig, email: String): String {
        val url = clientFactory(console).ssoLoginUrl(email, deviceId())
        store.dispatch(SsoAction.SignInStarted(console, email, url))
        val after = store.state.sso
        check(after is SsoState.AwaitingCallback && after.loginUrl == url) {
            "Cannot start a sign-in while a token request is in progress"
        }
        return url
    }

    /** Stops a sign-in that has not completed. It does nothing if no sign-in is waiting for the callback page. */
    fun cancelSignIn() {
        if (store.state.sso is SsoState.AwaitingCallback) store.dispatch(SsoAction.SignInCancelled)
    }

    /**
     * Called when a page that has a `#token_data` element sends its content.
     *
     * The data is accepted only if a sign-in is in progress and [senderUrl] is the callback page of the console. Only
     * the first callback is used, as in desktop `FeltWindowChild`: the reducer leaves [SsoState.AwaitingCallback] one
     * time only.
     *
     * @return true if this data started the token redemption.
     */
    internal fun onCallbackPage(senderUrl: String, rawTokenData: String): Boolean {
        val current = store.state.sso
        val callback = SsoCallbackData.parse(rawTokenData)
        val rejection =
            when {
                current !is SsoState.AwaitingCallback -> "no sign-in in progress"
                !current.console.isSsoCallback(senderUrl) -> "not the callback page of ${current.console.origin}"
                callback == null -> "no one-time token or user id"
                else -> null
            }
        if (rejection != null || callback == null) {
            store.dispatch(SsoAction.CallbackRejected(senderUrl, rejection.orEmpty()))
            return false
        }
        store.dispatch(SsoAction.CallbackAccepted(callback))
        // Read right after the dispatch. The redemption runs in another coroutine and cannot have completed yet.
        val after = store.state.sso
        return after is SsoState.Redeeming && after.callback === callback
    }

    /**
     * Returns an access token that is valid for at least the refresh margin. Refreshes the tokens if necessary. If a
     * refresh is in progress, waits for it.
     *
     * @throws IllegalStateException if there is no session, also when the refresh failed and the session ended.
     */
    suspend fun accessToken(): String {
        val session = awaitSession()
        if (!session.tokens.expiresSoon(clock(), refreshMarginMillis)) return session.tokens.accessToken
        return refresh(session.tokens.accessToken).accessToken
    }

    /**
     * Refreshes the tokens now, also if they do not expire soon. If a refresh is in progress, this call joins it and
     * does not start another refresh, as desktop Felt does.
     *
     * @throws IllegalStateException if there is no session, also when the refresh failed and the session ended.
     */
    suspend fun refreshNow(): ConsoleTokens =
        when (val state = store.state.sso) {
            is SsoState.SignedIn -> refresh(state.tokens.accessToken)
            else -> awaitSession().tokens
        }

    /**
     * Asks for new tokens to replace [staleAccessToken] and waits for the result. If a refresh is in progress, this
     * call joins it. If the tokens were already replaced, this call returns the new tokens.
     */
    private suspend fun refresh(staleAccessToken: String): ConsoleTokens {
        store.dispatch(SsoAction.RefreshRequested(staleAccessToken))
        return awaitSession().tokens
    }

    /**
     * Sends an authenticated request to the console. If the console answers 401 or 403, the client refreshes the tokens
     * and sends the request one more time. Desktop `ConsoleClient._fetch` does the same.
     *
     * @param path the console path, for example [ConsolePaths.WHOAMI].
     * @param postBody the JSON body for a POST request, or null for a GET request.
     */
    suspend fun callConsole(path: String, postBody: JsonObject? = null): ConsoleResponse {
        val token = accessToken()
        val client = clientFactory(awaitSession().console)

        suspend fun send(token: String) =
            if (postBody == null) {
                client.get(path, token)
            } else {
                client.post(path, token, postBody)
            }

        var response = send(token)
        if (response.status == HTTP_UNAUTHORIZED || response.status == HTTP_FORBIDDEN) {
            response = send(refresh(token).accessToken)
        }
        val httpMethod = if (postBody == null) "GET" else "POST"

        store.dispatch(SsoAction.ConsoleCallCompleted(httpMethod, path, response.status))

        return response
    }

    /**
     * Ends the session on the console and discards the tokens. The sign-out does not wait for a token redemption or a
     * token refresh. If one is in progress, the console logout is not sent, because the state has no session tokens.
     * When the result of that request arrives, a redemption result is ignored, but a refresh result signs the user in
     * again. A later version will cancel that request, so that the sign-out is clean.
     */
    suspend fun signOut() {
        val session = store.state.sso as? SsoState.SignedIn
        var status: Int? = null
        if (session != null) {
            try {
                status = clientFactory(session.console).logout(session.tokens.accessToken).status
            } catch (e: IOException) {
                logger.warn("Sign-out request failed. The local session is discarded.", e)
            }
        }
        store.dispatch(SsoAction.SignOutCompleted(status))
    }

    /** Waits until no refresh is in progress, then returns the session. */
    private suspend fun awaitSession(): SsoState.SignedIn =
        when (val state = store.stateFlow.first { it.sso !is SsoState.Refreshing }.sso) {
            is SsoState.SignedIn -> state
            is SsoState.Failed -> throw IllegalStateException("No enterprise SSO session: ${state.reason}")
            else -> throw IllegalStateException("No enterprise SSO session")
        }

    private companion object {
        const val DEFAULT_REFRESH_MARGIN_MILLIS = 60_000L
        const val HTTP_UNAUTHORIZED = 401
        const val HTTP_FORBIDDEN = 403
    }
}
