/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.support.utils

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class DomainMatcherTest {

    @Test
    fun `should perform basic domain matching for a given query`() {
        assertNull(segmentAwareDomainMatch("moz", listOf()))

        val urls =
            listOf(
                "http://www.mozilla.org",
                "http://Firefox.com",
                "https://mobile.twitter.com",
                "https://m.youtube.com",
                "https://en.Wikipedia.org/Wiki/Mozilla",
                "https://www.github.com/mozilla-mobile/fenix",
                "http://192.168.254.254:8000",
                "http://192.168.254.254:8000/admin",
                "http://иННая.локаль", // TODO add more test data for non-english locales
                "about:config",
                "about:crashes",
                "http://localhost:8080/index.html",
                "https://www.reddit.com/r/vancouver/comments/quu9lt/hwy_1_just_north_of_lytton_is_gone/",
            )
        // Full url matching.
        assertEquals(
            DomainMatch("http://www.mozilla.org", "http://www.mozilla.org"),
            segmentAwareDomainMatch("http://www.m", urls),
        )
        // Protocol stripping.
        assertEquals(
            DomainMatch("http://www.mozilla.org", "www.mozilla.org"),
            segmentAwareDomainMatch("www.moz", urls),
        )
        // Subdomain stripping.
        assertEquals(
            DomainMatch("http://www.mozilla.org", "mozilla.org"),
            segmentAwareDomainMatch("moz", urls),
        )
        assertEquals(
            DomainMatch("https://mobile.twitter.com", "twitter.com"),
            segmentAwareDomainMatch("twit", urls),
        )
        assertEquals(
            DomainMatch("https://m.youtube.com", "youtube.com"),
            segmentAwareDomainMatch("yo", urls),
        )
        // Subdomain stripping for sub-paths
        assertEquals(
            DomainMatch("https://www.github.com/mozilla-mobile/fenix", "github.com/mozilla-mobile/fenix"),
            segmentAwareDomainMatch("github.com/moz", urls),
        )
        // Case insensitivity.
        assertEquals(
            DomainMatch("http://firefox.com", "firefox.com"),
            segmentAwareDomainMatch("fire", urls),
        )
        // Urls with ports.
        assertEquals(
            DomainMatch("http://192.168.254.254:8000", "192.168.254.254:8000"),
            segmentAwareDomainMatch("192", urls),
        )
        assertEquals(
            DomainMatch("http://192.168.254.254:8000/admin", "192.168.254.254:8000/admin"),
            segmentAwareDomainMatch("192.168.254.254:8000/a", urls),
        )

        assertEquals(
            DomainMatch("http://localhost:8080/index.html", "localhost:8080/index.html"),
            segmentAwareDomainMatch("localhost", urls),
        )

        // About urls.
        assertEquals(
            DomainMatch("about:config", "about:config"),
            segmentAwareDomainMatch("abo", urls),
        )
        assertEquals(
            DomainMatch("about:config", "about:config"),
            segmentAwareDomainMatch("about:", urls),
        )
        assertEquals(
            DomainMatch("about:crashes", "about:crashes"),
            segmentAwareDomainMatch("about:cr", urls),
        )

        // Non-english locale.
        assertEquals(
            DomainMatch("http://инная.локаль", "инная.локаль"),
            segmentAwareDomainMatch("ин", urls),
        )

        assertNull(segmentAwareDomainMatch("nomatch", urls))
    }

    @Test
    fun `GIVEN a host that is exactly a common subdomain WHEN matching THEN it does not throw`() {
        listOf("http://www", "http://mobile", "http://m", "http://m/path", "http://www:8080").forEach { url ->
            assertFalse(doesUrlStartsWithText(url, "nomatch"))
            assertNull(segmentAwareDomainMatch("nomatch", listOf(url)))
        }

        assertEquals(
            DomainMatch("http://m/path", "m/path"),
            segmentAwareDomainMatch("m", listOf("http://m/path")),
        )
    }

    @Test
    fun `GIVEN a host starting with a common subdomain without a dot WHEN matching THEN it is not stripped`() {
        val urls = listOf("https://mail.example.com", "https://wwwfoo.com", "https://mobilesite.org")

        assertNull(segmentAwareDomainMatch("il", urls))
        assertNull(segmentAwareDomainMatch("oo", urls))
        assertNull(segmentAwareDomainMatch("ite", urls))
        assertFalse(doesUrlStartsWithText("https://mail.example.com", "ail"))

        assertEquals(
            DomainMatch("https://mail.example.com", "mail.example.com"),
            segmentAwareDomainMatch("mai", urls),
        )
    }
}
