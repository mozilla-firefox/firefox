/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import mozilla.components.concept.fetch.Client
import mozilla.components.concept.fetch.MutableHeaders
import mozilla.components.concept.fetch.Request
import mozilla.components.concept.fetch.Response

/**
 * A [Client] that acts as the console. It has the same rules as `ConsoleHttpHandler` in enterprise-firefox
 * `testing/enterprise/felt_tests.py`: the one-time token works one time, and each token request rotates both tokens.
 */
class FakeConsole : Client() {
    val requests = mutableListOf<Pair<Request, String?>>()
    var oneTimeToken: String? = "ott-1"
    var accessToken = ""
    var refreshToken = ""
    var expiresIn = 3600L
    var tokenStatusOverride: Int? = null
    var tokenBodyOverride: String? = null
    private var counter = 0

    override fun fetch(request: Request): Response {
        val body = request.body?.useStream { it.readBytes().toString(Charsets.UTF_8) }
        requests += request to body
        val path = request.url.substringAfter("://").substringAfter('/').let { "/" + it.substringBefore('?') }
        return when (path) {
            ConsolePaths.TOKEN -> token(parseJson(body))
            ConsolePaths.WHOAMI ->
                authenticated(request) { buildJsonObject { put("email", "nobody@example.com") }.toString() }
            ConsolePaths.SSO_LOGOUT ->
                authenticated(request) {
                    accessToken = ""
                    refreshToken = ""
                    "null"
                }
            else -> response(request, 404, "")
        }
    }

    private fun token(json: JsonObject): Response {
        val request = Request(ConsolePaths.TOKEN)
        val forced =
            tokenStatusOverride?.let { response(request, it, "") }
                ?: tokenBodyOverride?.let { response(request, 200, it) }
        if (forced != null) return forced
        val grantType = json.string("grant_type")
        val valid =
            when (grantType) {
                "one_time_token" -> json.string("one_time_token") == oneTimeToken
                "refresh_token" -> refreshToken.isNotEmpty() && json.string("refresh_token") == refreshToken
                else -> false
            }
        if (!valid) return response(request, 401, "")
        if (grantType == "one_time_token") oneTimeToken = null
        counter++
        accessToken = "access-$counter"
        refreshToken = "refresh-$counter"
        val reply = buildJsonObject {
            put("access_token", accessToken)
            put("token_type", "Bearer")
            put("expires_in", expiresIn)
            put("refresh_token", refreshToken)
            put("posture", buildJsonObject { put("edr_agents", buildJsonArray {}) })
            put("unknown_field", "a newer console can add fields")
        }
        return response(request, 200, reply.toString())
    }

    private fun authenticated(request: Request, body: () -> String): Response {
        val auth = request.headers?.get("Authorization")
        return if (accessToken.isNotEmpty() && auth == "Bearer $accessToken") {
            response(request, 200, body())
        } else {
            response(request, 401, "")
        }
    }

    private fun response(request: Request, status: Int, body: String) =
        Response(request.url, status, MutableHeaders(), Response.Body(body.byteInputStream()))
}

/** Parses a request body. A missing body gives an empty object. */
fun parseJson(text: String?): JsonObject = Json.parseToJsonElement(text ?: "{}").jsonObject

/** Returns the string value of [key], or null if the key is missing or the value is JSON null. */
fun JsonObject.string(key: String): String? = this[key]?.jsonPrimitive?.contentOrNull
