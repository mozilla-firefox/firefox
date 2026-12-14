/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.assertIs
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import mozilla.components.feature.enterprise.store.ActionLogMiddleware
import mozilla.components.feature.enterprise.store.EnterpriseSsoMiddleware
import mozilla.components.feature.enterprise.store.EnterpriseStore
import mozilla.components.feature.enterprise.store.FailureType
import mozilla.components.feature.enterprise.store.SsoAction
import mozilla.components.feature.enterprise.store.SsoState
import mozilla.components.support.base.log.Log
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
class EnterpriseSsoUseCasesTest {
    private val console = ConsoleConfig("https://console.example.com")
    private val callbackUrl = "https://console.example.com/sso/callback?code=abc"
    private val tokenData = """{"one_time_token":"ott-1","user_id":"u-42","email":"nobody@example.com","posture":{}}"""

    private var now = 1_000_000L
    private val fake = FakeConsole()
    private val postureCalls = mutableListOf<JsonObject?>()
    private val actionLog = RecordingLogSink().also { Log.addSink(it) }
    private lateinit var store: EnterpriseStore

    private val sso: SsoState
        get() = store.state.sso

    @After
    fun tearDown() {
        Log.reset()
    }

    private fun TestScope.useCases(): EnterpriseSsoUseCases {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val clientFactory = { config: ConsoleConfig ->
            ConsoleClient(fake, config, clock = { now }, ioDispatcher = dispatcher)
        }
        val postureProvider = DevicePostureProvider {
            postureCalls += it
            buildJsonObject { put("os", buildJsonObject { put("name", "Android") }) }
        }
        store =
            EnterpriseStore(
                middleware =
                    listOf(EnterpriseSsoMiddleware(clientFactory, postureProvider, this), ActionLogMiddleware())
            )
        return EnterpriseSsoUseCases(store, clientFactory, deviceId = { "device-1" }, clock = { now })
    }

    @Test
    fun `login URL has the parameters that desktop Felt sends`() = runTest {
        val url = useCases().beginSignIn(console, "a+b@example.com")
        assertEquals(
            "https://console.example.com/sso/login" +
                "?target=browser&email=a%2Bb%40example.com&deviceId=device-1&version=v2",
            url,
        )
        assertIs<SsoState.AwaitingCallback>(sso)
    }

    @Test
    fun `callback redeems the one-time token with the posture`() = runTest {
        val useCases = useCases()
        useCases.beginSignIn(console, "nobody@example.com")

        assertTrue(useCases.onCallbackPage(callbackUrl, tokenData))
        assertIs<SsoState.Redeeming>(sso)
        advanceUntilIdle()

        val state = sso as SsoState.SignedIn
        assertEquals("u-42", state.userId)
        assertEquals("access-1", state.tokens.accessToken)
        assertEquals(now + 3600_000L, state.tokens.expiresAtMillis)

        val (request, body) = fake.requests.single()
        assertEquals("https://console.example.com/api/browser/sso/token", request.url)
        val json = parseJson(body)
        assertEquals("one_time_token", json.string("grant_type"))
        assertEquals("ott-1", json.string("one_time_token"))
        assertEquals("Android", json["posture"]?.jsonObject?.get("os")?.jsonObject?.string("name"))
        // Fields that are null are not sent.
        assertFalse(json.containsKey("refresh_token"))
        assertNull(request.headers?.get("Authorization"))
        // The posture config of the callback goes to the posture provider.
        assertEquals("{}", postureCalls.single().toString())
    }

    @Test
    fun `callback from another page is ignored`() = runTest {
        val useCases = useCases()
        useCases.beginSignIn(console, "nobody@example.com")

        // ConsoleConfigTest checks the URL rules. This test checks that the use cases apply them.
        assertFalse(useCases.onCallbackPage("https://evil.example.com/sso/callback?x", tokenData))
        advanceUntilIdle()

        assertIs<SsoState.AwaitingCallback>(sso)
        assertTrue(fake.requests.isEmpty())
        assertTrue(actionLog.actions.last().startsWith("CallbackRejected("))
    }

    @Test
    fun `callback without a sign-in, a token or a user id is ignored`() = runTest {
        val useCases = useCases()
        assertFalse(useCases.onCallbackPage(callbackUrl, tokenData))

        useCases.beginSignIn(console, "nobody@example.com")
        assertFalse(useCases.onCallbackPage(callbackUrl, """{"one_time_token":"","user_id":"u"}"""))
        assertFalse(useCases.onCallbackPage(callbackUrl, """{"one_time_token":"ott-1"}"""))
        assertFalse(useCases.onCallbackPage(callbackUrl, "not json"))
        advanceUntilIdle()
        assertTrue(fake.requests.isEmpty())
    }

    @Test
    fun `only the first callback is used`() = runTest {
        val useCases = useCases()
        useCases.beginSignIn(console, "nobody@example.com")

        assertTrue(useCases.onCallbackPage(callbackUrl, tokenData))
        assertFalse(useCases.onCallbackPage(callbackUrl, tokenData))
        advanceUntilIdle()

        assertEquals(1, fake.requests.size)
    }

    @Test
    fun `cancel stops a sign-in that has not completed`() = runTest {
        val useCases = useCases()
        useCases.beginSignIn(console, "nobody@example.com")
        useCases.cancelSignIn()

        assertEquals(SsoState.SignedOut, sso)
        assertFalse(useCases.onCallbackPage(callbackUrl, tokenData))
    }

    @Test
    fun `cancel after the sign-in completed does nothing`() = runTest {
        val useCases = signedIn()
        val logSize = actionLog.actions.size
        useCases.cancelSignIn()

        assertIs<SsoState.SignedIn>(sso)
        assertEquals(logSize, actionLog.actions.size)
    }

    @Test
    fun `refused redemption fails the sign-in`() = runTest {
        val useCases = useCases()
        fake.tokenStatusOverride = 403
        useCases.beginSignIn(console, "nobody@example.com")
        useCases.onCallbackPage(callbackUrl, tokenData)
        advanceUntilIdle()

        assertEquals(
            SsoState.Failed(
                "Token redemption failed: Console refused the one-time token (HTTP 403)",
                FailureType.SignIn,
            ),
            sso,
        )
    }

    @Test
    fun `invalid token response fails the sign-in`() = runTest {
        val useCases = useCases()
        fake.tokenBodyOverride = """{"access_token":"a"}"""
        useCases.beginSignIn(console, "nobody@example.com")
        useCases.onCallbackPage(callbackUrl, tokenData)
        advanceUntilIdle()

        val state = sso as SsoState.Failed
        assertEquals(FailureType.SignIn, state.type)
        assertTrue(state.reason, state.reason.startsWith("Token redemption failed: Invalid token response"))
    }

    @Test
    fun `access token is refreshed when it expires soon`() = runTest {
        val useCases = signedIn()

        assertEquals("access-1", useCases.accessToken())
        now += 3600_000L - 30_000L // 30 seconds before expiry, inside the 60 second margin.
        assertEquals("access-2", useCases.accessToken())

        val body = parseJson(fake.requests.last().second)
        assertEquals("refresh_token", body.string("grant_type"))
        assertEquals("refresh-1", body.string("refresh_token"))
        assertTrue(body.containsKey("posture"))
        assertFalse(body.containsKey("one_time_token"))
        assertEquals(1, (sso as SsoState.SignedIn).refreshCount)
    }

    @Test
    fun `concurrent refreshes send one refresh request`() = runTest {
        val useCases = signedIn()
        now += 3600_000L

        val first = async { useCases.accessToken() }
        val second = async { useCases.accessToken() }
        val third = async { useCases.refreshNow().accessToken }

        assertEquals("access-2", first.await())
        assertEquals("access-2", second.await())
        assertEquals("access-2", third.await())
        assertEquals(1, fake.requests.count { parseJson(it.second).string("grant_type") == "refresh_token" })
        assertEquals(1, (sso as SsoState.SignedIn).refreshCount)
    }

    @Test
    fun `refused refresh token ends the session`() = runTest {
        val useCases = signedIn()
        fake.refreshToken = "rotated-elsewhere"

        assertNoSession { useCases.refreshNow() }
        val state = sso as SsoState.Failed
        assertEquals(FailureType.Refresh, state.type)
        assertTrue(state.reason, state.reason.contains("HTTP 401"))
    }

    @Test
    fun `console call sends the bearer token and retries one time after 401`() = runTest {
        val useCases = signedIn()

        assertEquals(200, useCases.callConsole(ConsolePaths.WHOAMI).status)
        assertEquals("Bearer access-1", fake.requests.last().first.headers?.get("Authorization"))

        // The console no longer accepts the access token. The use cases refresh and try again with the new token.
        fake.accessToken = "revoked"
        fake.requests.clear()
        val response = useCases.callConsole(ConsolePaths.WHOAMI)

        assertEquals(200, response.status)
        assertEquals(3, fake.requests.size)
        assertEquals("Bearer access-1", fake.requests[0].first.headers?.get("Authorization"))
        assertEquals("refresh_token", parseJson(fake.requests[1].second).string("grant_type"))
        assertEquals("Bearer access-2", fake.requests[2].first.headers?.get("Authorization"))
        val completed = actionLog.actions.filter { it.startsWith("ConsoleCallCompleted(") }
        assertEquals(2, completed.size)
        assertTrue(completed.toString(), completed.all { it.endsWith("status=200)") })
    }

    @Test
    fun `sign-out calls the console and discards the tokens`() = runTest {
        val useCases = signedIn()
        useCases.signOut()

        assertEquals(SsoState.SignedOut, sso)
        val (request, _) = fake.requests.last()
        assertEquals("https://console.example.com/sso/logout", request.url)
        assertEquals("", fake.accessToken)
        assertEquals(SsoAction.SignOutCompleted(200).toString(), actionLog.actions.last())
    }

    @Test
    fun `sign-out during a refresh ends the session without a logout request`() = runTest {
        val useCases = signedIn()
        // Start a refresh. Its network request runs only when the test suspends.
        store.dispatch(SsoAction.RefreshRequested("access-1"))
        assertEquals(SsoState.Refreshing, sso)
        // A caller that waits for the refresh.
        val waiting = async(start = CoroutineStart.UNDISPATCHED) { runCatching { useCases.accessToken() } }

        useCases.signOut()

        assertEquals(SsoState.SignedOut, sso)
        assertEquals(SsoAction.SignOutCompleted(null).toString(), actionLog.actions.last())
        assertIs<IllegalStateException>(waiting.await().exceptionOrNull())
        assertTrue(fake.requests.none { it.first.url.endsWith("/sso/logout") })
    }

    @Test
    fun `sign-in cannot start while a request is in progress`() = runTest {
        val useCases = signedIn()
        store.dispatch(SsoAction.RefreshRequested("access-1"))

        try {
            useCases.beginSignIn(console, "nobody@example.com")
            fail("Expected IllegalStateException")
        } catch (_: IllegalStateException) {
            // The refresh continues.
        }
        assertEquals(SsoState.Refreshing, sso)
        advanceUntilIdle()
        assertEquals("access-2", (sso as SsoState.SignedIn).tokens.accessToken)
    }

    private suspend fun assertNoSession(block: suspend () -> Unit) {
        try {
            block()
            fail("Expected IllegalStateException")
        } catch (_: IllegalStateException) {
            // The session ended.
        }
    }

    private fun TestScope.signedIn(): EnterpriseSsoUseCases {
        val useCases = useCases()
        useCases.beginSignIn(console, "nobody@example.com")
        useCases.onCallbackPage(callbackUrl, tokenData)
        advanceUntilIdle()
        check(sso is SsoState.SignedIn)
        fake.requests.clear()
        return useCases
    }
}
