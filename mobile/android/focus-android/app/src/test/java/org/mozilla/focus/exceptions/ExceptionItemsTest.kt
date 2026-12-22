/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.exceptions

import mozilla.components.concept.engine.content.blocking.TrackingProtectionException
import org.junit.Assert.assertEquals
import org.junit.Test

class ExceptionItemsTest {

    private fun exception(url: String) =
        object : TrackingProtectionException {
            override val url = url
        }

    @Test
    fun `exceptions are shown by domain and sorted ignoring case`() {
        val items =
            listOf(
                    exception("https://www.wikipedia.org"),
                    exception("https://Mozilla.org"),
                    exception("http://example.com"),
                )
                .toSortedItems()

        assertEquals(
            listOf(
                ExceptionItem(url = "http://example.com", domain = "example.com"),
                ExceptionItem(url = "https://Mozilla.org", domain = "Mozilla.org"),
                ExceptionItem(url = "https://www.wikipedia.org", domain = "wikipedia.org"),
            ),
            items,
        )
    }

    @Test
    fun `the same exception twice is kept twice`() {
        val items = listOf(exception("https://mozilla.org"), exception("https://mozilla.org")).toSortedItems()

        assertEquals(2, items.size)
    }
}
