/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.crash.ui

import org.junit.Assert.assertEquals
import org.junit.Test

class CrashListItemTest {

    @Test
    fun `WHEN converting a crash to its share text THEN it matches the legacy format`() {
        val stacktrace = "java.lang.RuntimeException: Boom\n\tat Foo.bar(Foo.kt:1)"
        val item =
            CrashListItem(
                uuid = "uuid-1",
                stacktrace = stacktrace,
                createdAt = 1_000L,
                reports =
                    listOf(
                        CrashListItem.Report(serviceName = "Sentry", url = "https://sentry.example/1"),
                        CrashListItem.Report(serviceName = "socorro", url = null),
                    ),
            )
        val legacy =
            DisplayableCrash(
                uuid = "uuid-1",
                stacktrace = stacktrace,
                createdAt = 1_000L,
                reports =
                    listOf(
                        DisplayableCrash.Report(serviceName = "Sentry", url = "https://sentry.example/1"),
                        DisplayableCrash.Report(serviceName = "socorro", url = null),
                    ),
            )

        val expected =
            "uuid-1\n" +
                "java.lang.RuntimeException: Boom\n" +
                " * Sentry: https://sentry.example/1\n" +
                " * socorro: <No URL>\n" +
                "----\n" +
                "$stacktrace\n"

        assertEquals(expected, item.toShareText())
        assertEquals(legacy.toString(), item.toShareText())
    }

    @Test
    fun `WHEN reading the title THEN it is the first stacktrace line`() {
        val item = CrashListItem(uuid = "uuid", stacktrace = "first\nsecond", createdAt = 0L, reports = emptyList())
        val nativeItem =
            CrashListItem(uuid = "uuid", stacktrace = "<native crash>", createdAt = 0L, reports = emptyList())

        assertEquals("first", item.title)
        assertEquals("<native crash>", nativeItem.title)
    }
}
