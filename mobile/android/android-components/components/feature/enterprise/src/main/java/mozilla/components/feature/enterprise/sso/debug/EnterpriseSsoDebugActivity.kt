/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso.debug

import android.content.Intent
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import java.io.IOException
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.feature.enterprise.sso.ConsoleConfig
import mozilla.components.feature.enterprise.sso.ConsoleException
import mozilla.components.feature.enterprise.sso.ConsolePaths
import mozilla.components.feature.enterprise.sso.EnterpriseSsoLoginActivity
import mozilla.components.feature.enterprise.sso.EnterpriseSsoUseCases
import mozilla.components.feature.enterprise.store.EnterpriseStore
import mozilla.components.feature.enterprise.store.SsoState
import mozilla.components.lib.state.ext.observeAsComposableState
import mozilla.components.support.ktx.android.view.setupPersistentInsets

/**
 * Debug UI for the enterprise SSO prototype. It shows the SSO state of the store, the masked tokens, the posture that
 * was sent, the console responses and the log of dispatched actions.
 *
 * The application extends this class, gives the dependencies, and declares the subclass in its manifest.
 *
 * For automated tests, these intent extras are accepted (the application must export the activity in debug builds):
 * - `console_url` and `email` fill in the fields.
 * - `auto_sign_in=true` starts the sign-in.
 * - `auto_verify=true` calls whoami, refreshes the tokens and calls whoami again after sign-in.
 * - `auto_sign_out=true` signs out.
 */
abstract class EnterpriseSsoDebugActivity : AppCompatActivity() {
    /** The store that has the SSO state. */
    protected abstract val store: EnterpriseStore

    /** The SSO use cases. */
    protected abstract val useCases: EnterpriseSsoUseCases

    /** The sink that keeps the dispatched actions. The application adds it to `Log`. */
    protected abstract val actionLogSink: EnterpriseSsoActionLogSink

    /** The subclass of [EnterpriseSsoLoginActivity] that the application declares in its manifest. */
    protected abstract val loginActivity: Class<out EnterpriseSsoLoginActivity>

    private val scope = MainScope()
    private val prefs by lazy { getSharedPreferences(PREFS_NAME, MODE_PRIVATE) }

    private var consoleUrl by mutableStateOf("")
    private var email by mutableStateOf("")
    private var response by mutableStateOf("")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        title = "Enterprise SSO (prototype)"
        consoleUrl = prefs.getString(EXTRA_CONSOLE_URL, null) ?: DEFAULT_CONSOLE_URL
        email = prefs.getString(EXTRA_EMAIL, null) ?: DEFAULT_EMAIL

        // Get the sink before handleIntent(), so that the application adds it to `Log` before an automatic sign-in.
        val actionLog = actionLogSink.lines
        val actions =
            listOf(
                DebugAction("Sign in") { signIn() },
                DebugAction("Refresh tokens") { scope.launch { call("Refresh") { useCases.refreshNow().toString() } } },
                DebugAction("GET whoami") { consoleCall(ConsolePaths.WHOAMI) },
                DebugAction("GET config") { consoleCall(ConsolePaths.CONFIG) },
                DebugAction("GET policies") { consoleCall(ConsolePaths.POLICIES) },
                DebugAction("Sign out") { scope.launch { useCases.signOut() } },
            )

        setContent {
            AcornTheme {
                val sso by store.observeAsComposableState { it.sso }
                val log by actionLog.collectAsState()
                EnterpriseSsoDebugScreen(
                    state =
                        EnterpriseSsoDebugState(
                            consoleUrl = consoleUrl,
                            email = email,
                            session = sessionText(sso, useCases.deviceIdentifier),
                            response = response,
                            posture = postureText(sso),
                            actionLog = actionLogText(log),
                        ),
                    onConsoleUrlChange = { consoleUrl = it },
                    onEmailChange = { email = it },
                    actions = actions,
                )
            }
        }
        window.setupPersistentInsets(consumeInsets = true)
        handleIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent)
    }

    override fun onDestroy() {
        super.onDestroy()
        scope.cancel()
    }

    private fun handleIntent(intent: Intent) {
        intent.getStringExtra(EXTRA_CONSOLE_URL)?.let { consoleUrl = it }
        intent.getStringExtra(EXTRA_EMAIL)?.let { email = it }
        val autoVerify = intent.getBooleanExtra(EXTRA_AUTO_VERIFY, false)
        if (intent.getBooleanExtra(EXTRA_AUTO_SIGN_IN, false)) signIn()
        if (autoVerify) scope.launch { verify() }
        if (intent.getBooleanExtra(EXTRA_AUTO_SIGN_OUT, false)) scope.launch { useCases.signOut() }
    }

    private fun signIn() {
        val console =
            try {
                ConsoleConfig(consoleUrl.trim())
            } catch (e: IllegalArgumentException) {
                response = "Invalid console address: ${e.message}"
                return
            }
        val trimmedEmail = email.trim()
        prefs.edit {
            putString(EXTRA_CONSOLE_URL, console.baseUrl)
            putString(EXTRA_EMAIL, trimmedEmail)
        }
        val loginUrl =
            try {
                useCases.beginSignIn(console, trimmedEmail)
            } catch (e: IllegalStateException) {
                response = e.message.orEmpty()
                return
            }
        startActivity(EnterpriseSsoLoginActivity.intent(this, loginActivity, loginUrl))
    }

    /** Waits for the sign-in to complete, then checks the access token, the refresh and the rotated access token. */
    private suspend fun verify() {
        val state = store.stateFlow.first { it.sso is SsoState.SignedIn || it.sso is SsoState.Failed }.sso
        if (state !is SsoState.SignedIn) return
        call("GET ${ConsolePaths.WHOAMI}") {
            useCases.callConsole(ConsolePaths.WHOAMI).let { "HTTP ${it.status}\n${it.body}" }
        }
        call("Refresh") { useCases.refreshNow().toString() }
        call("GET ${ConsolePaths.WHOAMI} (after refresh)") {
            useCases.callConsole(ConsolePaths.WHOAMI).let { "HTTP ${it.status}\n${it.body}" }
        }
        response += "\n\nverify: done"
    }

    private fun consoleCall(path: String) {
        scope.launch {
            call("GET $path") {
                useCases.callConsole(path).let { "HTTP ${it.status}\n${it.body}" }
            }
        }
    }

    private suspend fun call(label: String, block: suspend () -> String) {
        val result =
            try {
                block()
            } catch (e: ConsoleException) {
                "Console error: HTTP ${e.status}: ${e.message}"
            } catch (e: IOException) {
                "Network error: ${e.message}"
            } catch (e: IllegalStateException) {
                "Error: ${e.message}"
            }
        response = "$label\n${prettyJson(result)}"
    }

    private companion object {
        const val PREFS_NAME = "enterprise_sso_debug"
        const val EXTRA_CONSOLE_URL = "console_url"
        const val EXTRA_EMAIL = "email"
        const val EXTRA_AUTO_SIGN_IN = "auto_sign_in"
        const val EXTRA_AUTO_VERIFY = "auto_verify"
        const val EXTRA_AUTO_SIGN_OUT = "auto_sign_out"
        const val DEFAULT_CONSOLE_URL = "http://localhost:8765"
        const val DEFAULT_EMAIL = "nobody@example.com"
    }
}
