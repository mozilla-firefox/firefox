/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso.debug

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import mozilla.components.feature.enterprise.sso.ConsoleConfig
import mozilla.components.feature.enterprise.sso.ConsoleTokens
import mozilla.components.feature.enterprise.store.FailureType
import mozilla.components.feature.enterprise.store.SsoState
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class EnterpriseSsoDebugScreenTest {
    private val format = SimpleDateFormat("HH:mm:ss", Locale.ROOT).apply { timeZone = TimeZone.getTimeZone("UTC") }
    private val console = ConsoleConfig("https://console.example.com")
    private val tokens =
        ConsoleTokens(
            accessToken = "access-token-123",
            refreshToken = "refresh-token-456",
            tokenType = "Bearer",
            expiresAtMillis = 70_000L,
            postureConfig = null,
        )
    private val signedIn =
        SsoState.SignedIn(
            console = console,
            userId = "user-1",
            email = "nobody@example.com",
            tokens = tokens,
            lastPosture = buildJsonObject { put("os", "Android") },
            refreshCount = 1,
        )

    @Test
    fun `session text shows the state first and then the device id`() {
        assertEquals(
            "state: SIGNED_OUT\ndevice id: device-1",
            sessionText(SsoState.SignedOut, "device-1", 0L),
        )
        assertEquals(
            "state: FAILED\ndevice id: device-1\ntype: Refresh\nreason: expired",
            sessionText(SsoState.Failed("expired", FailureType.Refresh), "device-1", 0L),
        )
    }

    @Test
    fun `session text of a signed-in state has masked tokens and the time until they expire`() {
        val text = sessionText(signedIn, "device-1", nowMillis = 10_000L, dateFormat = format)

        assertEquals(
            listOf(
                "state: SIGNED_IN",
                "device id: device-1",
                "console: https://console.example.com",
                "user id: user-1",
                "email: nobody@example.com",
                "access token: access…(16 chars)",
                "refresh token: refres…(17 chars)",
                "expires: 00:01:10 (in 60s)",
                "refresh count: 1",
                "posture config: none",
            ),
            text.lines(),
        )
    }

    @Test
    fun `posture text shows the last posture only when signed in`() {
        assertEquals("{\n    \"os\": \"Android\"\n}", postureText(signedIn))
        assertEquals("(not sent yet)", postureText(signedIn.copy(lastPosture = null)))
        assertEquals("(not sent yet)", postureText(SsoState.Refreshing))
    }

    @Test
    fun `action log text shows the newest action first`() {
        val lines = listOf(ActionLogLine(1_000L, "first"), ActionLogLine(2_000L, "second"))

        assertEquals("00:00:02  second\n00:00:01  first", actionLogText(lines, format))
    }

    @Test
    fun `pretty json formats the body after the first line`() {
        assertEquals("HTTP 200\n{\n    \"a\": 1\n}", prettyJson("HTTP 200\n{\"a\":1}"))
        assertEquals("HTTP 500\nnot json", prettyJson("HTTP 500\nnot json"))
    }
}
