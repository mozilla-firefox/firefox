/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import mozilla.components.concept.fetch.Client
import mozilla.components.concept.fetch.MutableHeaders
import mozilla.components.concept.fetch.Request

/**
 * Makes the HTTP calls to the enterprise console. The requests are the same as the requests of `ConsoleClient` in
 * desktop Felt.
 *
 * @param client the HTTP client. Use the engine client so that the requests use the Gecko network stack.
 * @property config the console address.
 * @param clock gives the current time in milliseconds.
 * @param ioDispatcher the dispatcher for the blocking calls to [client].
 */
class ConsoleClient(
    private val client: Client,
    val config: ConsoleConfig,
    private val clock: () -> Long = System::currentTimeMillis,
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
) {
    /**
     * Returns the URL that starts the SSO flow. The console sends a redirect to the identity provider. After sign-in,
     * the identity provider sends the user back to [ConsolePaths.SSO_CALLBACK].
     *
     * @param email the email address that the identity provider shows in its sign-in form.
     * @param deviceId a random identifier that stays the same for this installation.
     */
    fun ssoLoginUrl(email: String, deviceId: String): String =
        config.url(
            ConsolePaths.SSO_LOGIN,
            listOf(
                "target" to "browser",
                "email" to email,
                "deviceId" to deviceId,
                "version" to SSO_LOGIN_VERSION,
            ),
        )

    /**
     * Exchanges the one-time token from the SSO callback for session tokens. The console starts a session only if a
     * posture is in the same request.
     *
     * @throws ConsoleException if the console refuses the request.
     * @throws IOException if there is a network error.
     */
    suspend fun redeemOneTimeToken(oneTimeToken: String, posture: JsonObject): ConsoleTokens {
        val body = TokenRequest(grantType = "one_time_token", oneTimeToken = oneTimeToken, posture = posture)
        val response = send(ConsolePaths.TOKEN, Request.Method.POST, body = consoleJson.encodeToString(body))
        if (!response.isSuccess) {
            throw ConsoleException(response.status, "Console refused the one-time token (HTTP ${response.status})")
        }
        return ConsoleTokens.parse(response, clock())
    }

    /**
     * Gets new session tokens with [refreshToken]. The console rotates the refresh token, so do not use [refreshToken]
     * again after this call.
     *
     * @throws ReauthRequiredException if the console refuses the refresh token (401 or 403).
     * @throws ConsoleException for other HTTP errors.
     * @throws IOException if there is a network error.
     */
    suspend fun refreshTokens(refreshToken: String, posture: JsonObject?): ConsoleTokens {
        val body = TokenRequest(grantType = "refresh_token", refreshToken = refreshToken, posture = posture)
        val response = send(ConsolePaths.TOKEN, Request.Method.POST, body = consoleJson.encodeToString(body))
        when {
            response.status == HTTP_UNAUTHORIZED || response.status == HTTP_FORBIDDEN ->
                throw ReauthRequiredException(response.status, "Invalid refresh token (${response.status})")
            !response.isSuccess -> throw ConsoleException(response.status, "Token refresh failed (${response.status})")
        }
        return ConsoleTokens.parse(response, clock())
    }

    /** Sends an authenticated GET request to [path]. */
    suspend fun get(path: String, accessToken: String): ConsoleResponse =
        send(path, Request.Method.GET, accessToken = accessToken)

    /** Sends an authenticated POST request with a JSON [body] to [path]. */
    suspend fun post(path: String, accessToken: String, body: JsonObject): ConsoleResponse =
        send(path, Request.Method.POST, accessToken = accessToken, body = body.toString())

    /** Tells the console to end the session. */
    suspend fun logout(accessToken: String): ConsoleResponse =
        post(ConsolePaths.SSO_LOGOUT, accessToken, JsonObject(emptyMap()))

    private suspend fun send(
        path: String,
        method: Request.Method,
        accessToken: String? = null,
        body: String? = null,
    ): ConsoleResponse =
        withContext(ioDispatcher) {
            val headers = MutableHeaders("Accept" to "application/json")
            if (accessToken != null) headers.set("Authorization", "Bearer $accessToken")
            if (body != null) headers.set("Content-Type", "application/json")
            val request =
                Request(
                    url = config.url(path),
                    method = method,
                    headers = headers,
                    connectTimeout = TIMEOUT_SECONDS to TimeUnit.SECONDS,
                    readTimeout = TIMEOUT_SECONDS to TimeUnit.SECONDS,
                    body = body?.let { Request.Body.fromString(it) },
                    useCaches = false,
                )
            client.fetch(request).use { response ->
                ConsoleResponse(response.status, response.body.string(Charsets.UTF_8))
            }
        }

    private companion object {
        /** The login flow version. Desktop Felt sends the same value (`SSO_LOGIN_VERSION`). */
        const val SSO_LOGIN_VERSION = "v2"
        const val TIMEOUT_SECONDS = 60L
        const val HTTP_UNAUTHORIZED = 401
        const val HTTP_FORBIDDEN = 403
    }
}
