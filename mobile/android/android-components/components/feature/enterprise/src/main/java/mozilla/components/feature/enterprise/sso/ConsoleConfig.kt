/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import android.net.Uri
import androidx.core.net.toUri

/**
 * The address of the enterprise console that controls the SSO flow.
 *
 * Desktop Felt reads the same value from the `enterprise.console.address` pref.
 *
 * @property baseUrl the console address, for example `https://console.example.com`. Only `https` is accepted, but
 *   `http` is accepted for `localhost` and `127.0.0.1` so that a local test console can be used.
 */
data class ConsoleConfig(val baseUrl: String) {
    private val uri: Uri = baseUrl.trimEnd('/').toUri()

    init {
        val scheme = uri.scheme?.lowercase()
        val host = uri.host?.lowercase()
        require(host != null) { "Console address has no host: $baseUrl" }
        require(scheme == "https" || (scheme == "http" && host in LOCAL_HOSTS)) {
            "Console address must use https (http is only accepted for a local host): $baseUrl"
        }
        require(uri.encodedPath.isNullOrEmpty()) { "Console address must have no path: $baseUrl" }
        require(uri.encodedQuery == null && uri.encodedFragment == null) {
            "Console address must have no query and no fragment: $baseUrl"
        }
    }

    /** The origin of the console (scheme, host and port), with no path. */
    val origin: Uri = requireNotNull(uri.origin())

    /** The SSO callback page of this console, with no query and no fragment. */
    private val ssoCallback: Uri = origin.buildUpon().path(ConsolePaths.SSO_CALLBACK).build()

    /** Returns the absolute URL of [path] on the console, with the [query] parameters in the given order. */
    fun url(path: String, query: List<Pair<String, String>> = emptyList()): String =
        origin
            .buildUpon()
            .path(path)
            .apply { query.forEach { (key, value) -> appendQueryParameter(key, value) } }
            .build()
            .toString()

    /**
     * Returns true if [url] is the SSO callback page of this console. The same origin and the callback path are
     * necessary. The query and the fragment of [url] are ignored.
     */
    fun isSsoCallback(url: String): Boolean {
        val candidate = url.toUri()
        val page = candidate.origin().buildUpon().encodedPath(candidate.encodedPath).build()
        return page == ssoCallback
    }

    private companion object {
        /**
         * Returns the origin of this URI (scheme, host and port) in lower case. The authority is null if the URI has no
         * host.
         *
         * This allows us to take any [Uri] passed in and use it to compare if it is an SSO callback.
         */
        fun Uri.origin(): Uri {
            val authority = host?.lowercase()?.let { if (port == -1) it else "$it:$port" }
            return Uri.Builder().scheme(normalizeScheme().scheme).encodedAuthority(authority).build()
        }

        val LOCAL_HOSTS = setOf("localhost", "127.0.0.1")
    }
}

/** Paths of the console endpoints. They are the same as `ConsoleClient._paths` in desktop Felt. */
object ConsolePaths {
    const val SSO_LOGIN = "/sso/login"
    const val SSO_LOGOUT = "/sso/logout"
    const val SSO_CALLBACK = "/sso/callback"
    const val TOKEN = "/api/browser/sso/token"
    const val CONFIG = "/api/browser/config"
    const val POLICIES = "/api/browser/policies"
    const val WHOAMI = "/api/browser/whoami"
}
