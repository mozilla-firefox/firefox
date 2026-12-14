/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import kotlinx.serialization.json.JsonObject

/**
 * The data that the console puts in the `#token_data` element of the SSO callback page.
 *
 * @property oneTimeToken the single-use token that [ConsoleClient.redeemOneTimeToken] exchanges for [ConsoleTokens].
 * @property userId the console user identifier. Desktop Felt makes the profile name from it.
 * @property email the email address of the user, if the console sends it.
 * @property postureConfig the posture configuration, for example `{"edr_agents": [...]}`. It is not device data. It
 *   tells the client which posture data to collect.
 */
data class SsoCallbackData(
    val oneTimeToken: String,
    val userId: String,
    val email: String?,
    val postureConfig: JsonObject?,
) {
    override fun toString(): String =
        "SsoCallbackData(oneTimeToken=${mask(oneTimeToken)}, userId=$userId, email=$email)"

    companion object {
        /**
         * Parses the text of the `#token_data` element. Returns null if the text is not JSON, if the one-time token is
         * missing or empty, or if `user_id` is missing. Desktop `FeltWindowChild` and `FeltProcessParent` use the same
         * rules.
         */
        fun parse(raw: String): SsoCallbackData? {
            val payload =
                try {
                    consoleJson.decodeFromString<TokenDataPayload>(raw)
                } catch (_: IllegalArgumentException) {
                    return null
                }
            val userId = payload.userId
            if (payload.oneTimeToken.isEmpty() || userId.isNullOrEmpty()) return null
            return SsoCallbackData(
                oneTimeToken = payload.oneTimeToken,
                userId = userId,
                email = payload.email,
                postureConfig = payload.posture,
            )
        }
    }
}

/**
 * The session tokens from the console token endpoint.
 *
 * @property accessToken the Bearer token for console API calls.
 * @property refreshToken the token that gets new session tokens. The console rotates it on each refresh.
 * @property tokenType the token type, usually `Bearer`.
 * @property expiresAtMillis the time (milliseconds since the epoch) when [accessToken] expires.
 * @property postureConfig the posture configuration that the console adds to each token response.
 */
data class ConsoleTokens(
    val accessToken: String,
    val refreshToken: String,
    val tokenType: String,
    val expiresAtMillis: Long,
    val postureConfig: JsonObject?,
) {
    /** Returns true if [accessToken] expires in less than [marginMillis] after [nowMillis]. */
    fun expiresSoon(nowMillis: Long, marginMillis: Long): Boolean = expiresAtMillis - nowMillis < marginMillis

    override fun toString(): String =
        "ConsoleTokens(accessToken=${mask(accessToken)}, refreshToken=${mask(refreshToken)}, " +
            "tokenType=$tokenType, expiresAtMillis=$expiresAtMillis)"

    internal companion object {
        /**
         * Parses a token endpoint response. [nowMillis] is the time when the response was received.
         *
         * @throws ConsoleException if the response is not a valid token response.
         */
        fun parse(response: ConsoleResponse, nowMillis: Long): ConsoleTokens {
            val payload =
                try {
                    consoleJson.decodeFromString<TokenResponse>(response.body)
                } catch (e: IllegalArgumentException) {
                    throw ConsoleException(response.status, "Invalid token response: ${e.message}")
                }
            return ConsoleTokens(
                accessToken = payload.accessToken,
                refreshToken = payload.refreshToken,
                tokenType = payload.tokenType,
                expiresAtMillis = nowMillis + payload.expiresIn * MILLIS_PER_SECOND,
                postureConfig = payload.posture,
            )
        }
    }
}

/** A response from an authenticated console API call. */
data class ConsoleResponse(val status: Int, val body: String) {
    /** True for a 2xx status. */
    val isSuccess: Boolean
        get() = status in SUCCESS_RANGE
}

/** The console refused a request. [status] is the HTTP status. */
open class ConsoleException(val status: Int, message: String) : Exception(message)

/**
 * The console refused the refresh token (HTTP 401 or 403). The user must sign in again. Desktop Felt uses
 * `ReauthRequiredError` for the same condition.
 */
class ReauthRequiredException(status: Int, message: String) : ConsoleException(status, message)

/** Returns the first [visible] characters of a secret and hides the remaining characters. */
fun mask(secret: String, visible: Int = 6): String =
    if (secret.length <= visible) "***" else secret.take(visible) + "…(" + secret.length + " chars)"

internal const val MILLIS_PER_SECOND = 1000L
private val SUCCESS_RANGE = 200..299
