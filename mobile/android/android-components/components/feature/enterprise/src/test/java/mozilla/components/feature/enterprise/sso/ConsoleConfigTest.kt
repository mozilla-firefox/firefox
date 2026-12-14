/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ConsoleConfigTest {
    @Test
    fun `origin is in lower case and has no path or trailing slash`() {
        assertEquals("https://console.example.com", ConsoleConfig("HTTPS://Console.Example.com/").origin.toString())
        assertEquals(
            "https://console.example.com:8443",
            ConsoleConfig("https://console.example.com:8443").origin.toString(),
        )
    }

    @Test
    fun `an address with parts that the origin does not keep is refused`() {
        listOf(
                "https://console.example.com/x",
                "https://console.example.com/?x=1",
                "https://console.example.com#top",
            )
            .forEach { address ->
                assertThrows(address, IllegalArgumentException::class.java) { ConsoleConfig(address) }
            }
    }

    @Test
    fun `http is accepted only for a local host`() {
        assertEquals("http://localhost:8080", ConsoleConfig("http://localhost:8080").origin.toString())
        assertEquals("http://127.0.0.1", ConsoleConfig("http://127.0.0.1").origin.toString())
        assertThrows(IllegalArgumentException::class.java) { ConsoleConfig("http://console.example.com") }
    }

    @Test
    fun `invalid console addresses are refused with IllegalArgumentException`() {
        listOf("", "not a url", "console.example.com", "ftp://console.example.com").forEach { address ->
            assertThrows(address, IllegalArgumentException::class.java) { ConsoleConfig(address) }
        }
    }

    @Test
    fun `url adds the path and encodes the query`() {
        val config = ConsoleConfig("https://console.example.com/")
        assertEquals("https://console.example.com/api/browser/config", config.url(ConsolePaths.CONFIG))
        assertEquals(
            "https://console.example.com/sso/login?email=a%20b%2Bc%40example.com&x=1",
            config.url(ConsolePaths.SSO_LOGIN, listOf("email" to "a b+c@example.com", "x" to "1")),
        )
    }

    @Test
    fun `isSsoCallback needs the same origin and the callback path`() {
        val config = ConsoleConfig("https://console.example.com")
        assertTrue(config.isSsoCallback("https://console.example.com/sso/callback?code=abc"))
        assertTrue(config.isSsoCallback("https://CONSOLE.example.com/sso/callback"))
        assertFalse(config.isSsoCallback("https://console.example.com/sso/callback/x"))
        assertFalse(config.isSsoCallback("https://console.example.com.evil.com/sso/callback"))
        assertFalse(config.isSsoCallback("https://evil.com#@console.example.com/sso/callback"))
        assertTrue(config.isSsoCallback("https://console.example.com/sso/callback#top"))
        assertFalse(config.isSsoCallback("https://console.example.com/sso%2Fcallback"))
        assertFalse(config.isSsoCallback("https://console.example.com:443/sso/callback"))
        assertFalse(config.isSsoCallback("https://console.example.com:8443/sso/callback"))
        assertFalse(config.isSsoCallback("http://console.example.com/sso/callback"))
        assertFalse(config.isSsoCallback("not a url"))
        assertFalse(config.isSsoCallback(""))
    }
}
