/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.store

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.serialization.json.JsonObject
import mozilla.components.feature.enterprise.sso.ConsoleConfig
import mozilla.components.feature.enterprise.sso.ConsoleTokens
import mozilla.components.feature.enterprise.sso.RecordingLogSink
import mozilla.components.feature.enterprise.sso.SsoCallbackData
import mozilla.components.support.base.log.Log
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ActionLogMiddlewareTest {
    private val sink = RecordingLogSink().also { Log.addSink(it) }
    private val store = EnterpriseStore(middleware = listOf(ActionLogMiddleware()))

    @After
    fun tearDown() {
        Log.reset()
    }

    @Test
    fun `each action goes to the log sinks after the reducer`() {
        val actions = (1..3).map { SsoAction.ConsoleCallCompleted("GET", "/path-$it", 200) }
        actions.forEach { store.dispatch(it) }

        assertEquals(actions.map { it.toString() }, sink.actions)
        assertEquals(List(3) { Log.Priority.DEBUG }, sink.priorities)
    }

    @Test
    fun `actions that do not change the state are logged`() {
        store.dispatch(SsoAction.SignInCancelled)

        assertEquals(SsoState.SignedOut, store.state.sso)
        assertEquals(listOf("SignInCancelled"), sink.actions)
    }

    @Test
    fun `logged actions do not show secrets`() {
        val console = ConsoleConfig("https://console.example.com")
        val callback = SsoCallbackData("ott-secret-1", "u-1", null, null)
        val tokens = ConsoleTokens("access-secret-1", "refresh-secret-1", "Bearer", 0L, null)
        val session = SsoState.SignedIn(console, "u-1", null, tokens, JsonObject(emptyMap()), 1)
        listOf(
                SsoAction.SignInStarted(console, "nobody@example.com", "https://login"),
                SsoAction.CallbackAccepted(callback),
                SsoAction.TokensIssued(callback, tokens, JsonObject(emptyMap())),
                SsoAction.RefreshRequested("access-secret-1"),
                SsoAction.TokensRefreshed(session),
            )
            .forEach { store.dispatch(it) }

        assertEquals(5, sink.actions.size)
        for (text in sink.actions) {
            for (secret in listOf("ott-secret-1", "access-secret-1", "refresh-secret-1")) {
                assertFalse("$secret in $text", text.contains(secret))
            }
        }
    }
}
