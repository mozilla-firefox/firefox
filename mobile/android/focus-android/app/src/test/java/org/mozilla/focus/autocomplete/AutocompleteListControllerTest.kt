/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.autocomplete

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AutocompleteListControllerTest {

    private var savedDomains = listOf("mozilla.org", "example.com", "wikipedia.org")
    private val saves = mutableListOf<List<String>>()
    private val removed = mutableListOf<String>()
    private var recordedRemovals = 0
    private var recordedReorders = 0

    private val controller =
        AutocompleteListController(
            loadDomains = { savedDomains },
            saveDomains = { domains ->
                saves.add(domains)
                savedDomains = domains
            },
            removeDomain = { domain ->
                removed.add(domain)
                savedDomains = savedDomains - domain
            },
            recordRemoval = { recordedRemovals++ },
            recordReorder = { recordedReorders++ },
        )

    @Test
    fun `loading shows the saved URLs in their order`() {
        controller.load()

        assertEquals(listOf("mozilla.org", "example.com", "wikipedia.org"), controller.domains)
    }

    @Test
    fun `loading again shows URLs added since`() {
        controller.load()
        savedDomains = savedDomains + "firefox.com"

        controller.load()

        assertEquals(listOf("mozilla.org", "example.com", "wikipedia.org", "firefox.com"), controller.domains)
    }

    @Test
    fun `removing a URL removes and records it once`() {
        controller.load()

        controller.remove("example.com")

        assertEquals(listOf("mozilla.org", "wikipedia.org"), controller.domains)
        assertEquals(listOf("example.com"), removed)
        assertEquals(1, recordedRemovals)
    }

    @Test
    fun `tapping a removed URL again does nothing`() {
        controller.load()

        controller.remove("example.com")
        controller.remove("example.com")

        assertEquals(listOf("example.com"), removed)
        assertEquals(1, recordedRemovals)
    }

    @Test
    fun `removing the last URL keeps an empty list`() {
        savedDomains = listOf("mozilla.org")
        controller.load()

        controller.remove("mozilla.org")

        assertTrue(controller.domains.isEmpty())
        assertEquals(1, recordedRemovals)
    }

    @Test
    fun `a drag step saves the order shown and records it once`() {
        controller.load()

        controller.move(0, 1)

        assertEquals(listOf("example.com", "mozilla.org", "wikipedia.org"), controller.domains)
        assertEquals(listOf(controller.domains), saves)
        assertEquals(1, recordedReorders)
    }

    @Test
    fun `a drag across several rows saves and records each step and ends with the order shown`() {
        controller.load()

        controller.move(0, 1)
        controller.move(1, 2)

        assertEquals(listOf("example.com", "wikipedia.org", "mozilla.org"), controller.domains)
        assertEquals(
            listOf(
                listOf("example.com", "mozilla.org", "wikipedia.org"),
                listOf("example.com", "wikipedia.org", "mozilla.org"),
            ),
            saves,
        )
        assertEquals(controller.domains, savedDomains)
        assertEquals(2, recordedReorders)
    }

    @Test
    fun `a move shifts the URLs between instead of swapping`() {
        controller.load()

        controller.move(2, 0)

        assertEquals(listOf("wikipedia.org", "mozilla.org", "example.com"), controller.domains)
        assertEquals(controller.domains, savedDomains)
    }

    @Test
    fun `invalid moves are ignored`() {
        controller.load()

        controller.move(1, 1)
        controller.move(-1, 0)
        controller.move(2, 3)

        assertTrue(saves.isEmpty())
        assertEquals(0, recordedReorders)
    }

    @Test
    fun `moving up saves and records once`() {
        controller.load()

        controller.moveUp("example.com")

        assertEquals(listOf("example.com", "mozilla.org", "wikipedia.org"), controller.domains)
        assertEquals(listOf(controller.domains), saves)
        assertEquals(1, recordedReorders)
    }

    @Test
    fun `moving down saves and records once`() {
        controller.load()

        controller.moveDown("example.com")

        assertEquals(listOf("mozilla.org", "wikipedia.org", "example.com"), controller.domains)
        assertEquals(listOf(controller.domains), saves)
        assertEquals(1, recordedReorders)
    }

    @Test
    fun `moving up the first URL and down the last one is ignored`() {
        controller.load()

        controller.moveUp("mozilla.org")
        controller.moveDown("wikipedia.org")
        controller.moveUp("removed.org")

        assertEquals(listOf("mozilla.org", "example.com", "wikipedia.org"), controller.domains)
        assertTrue(saves.isEmpty())
        assertEquals(0, recordedReorders)
    }
}
