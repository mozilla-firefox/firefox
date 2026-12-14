/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject

/**
 * The JSON configuration for the console wire format.
 * - Unknown keys are ignored, so a newer console does not break the client.
 * - Null values are not sent, so optional request fields are left out (desktop Felt does the same for the refresh
 *   posture).
 */
internal val consoleJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = true
}

/** The JSON in the `#token_data` element of the SSO callback page. */
@Serializable
internal data class TokenDataPayload(
    @SerialName("one_time_token") val oneTimeToken: String = "",
    @SerialName("user_id") val userId: String? = null,
    val email: String? = null,
    val posture: JsonObject? = null,
)

/** The body of `POST /api/browser/sso/token`, for the `one_time_token` and the `refresh_token` grants. */
@Serializable
internal data class TokenRequest(
    @SerialName("grant_type") val grantType: String,
    @SerialName("one_time_token") val oneTimeToken: String? = null,
    @SerialName("refresh_token") val refreshToken: String? = null,
    val posture: JsonObject? = null,
)

/** The response of `POST /api/browser/sso/token`. */
@Serializable
internal data class TokenResponse(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String,
    @SerialName("expires_in") val expiresIn: Long,
    @SerialName("token_type") val tokenType: String = "Bearer",
    val posture: JsonObject? = null,
)

/** The message that the content script of the built-in extension sends. */
@Serializable internal data class CallbackMessage(val type: String = "", val data: String = "")
