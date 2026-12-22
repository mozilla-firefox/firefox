/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.exceptions

import mozilla.components.concept.engine.content.blocking.TrackingProtectionException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ExceptionsListControllerTest {

    private val mozilla = exception("https://mozilla.org")
    private val example = exception("https://example.com")

    private val pendingFetches = mutableListOf<(List<TrackingProtectionException>) -> Unit>()
    private val removed = mutableListOf<TrackingProtectionException>()
    private var pendingRemoveAll: (() -> Unit)? = null
    private var navigateUps = 0
    private var recordedRemovals = 0
    private val recordedRemoveAllCounts = mutableListOf<Int>()

    private val controller =
        ExceptionsListController(
            fetchExceptions = { onResult -> pendingFetches.add(onResult) },
            removeException = { exception -> removed.add(exception) },
            removeAllExceptions = { onRemoved -> pendingRemoveAll = onRemoved },
            navigateUp = { navigateUps++ },
            recordRemoval = { recordedRemovals++ },
            recordRemoveAll = { count -> recordedRemoveAllCounts.add(count) },
        )

    private fun exception(url: String) =
        object : TrackingProtectionException {
            override val url = url
        }

    private fun item(exception: TrackingProtectionException) = listOf(exception).toSortedItems().single()

    private fun loadWith(vararg exceptions: TrackingProtectionException) {
        controller.load()
        pendingFetches.removeAt(0)(exceptions.toList())
    }

    @Test
    fun `loading shows the exceptions`() {
        loadWith(mozilla, example)

        assertEquals(listOf(mozilla, example), controller.exceptions)
        assertEquals(0, navigateUps)
    }

    @Test
    fun `loading no exceptions leaves the screen`() {
        loadWith()

        assertEquals(1, navigateUps)
    }

    @Test
    fun `removing an exception removes and records it once without reloading`() {
        loadWith(mozilla, example)

        controller.remove(item(mozilla))

        assertEquals(listOf(example), controller.exceptions)
        assertEquals(listOf(mozilla), removed)
        assertEquals(1, recordedRemovals)
        assertTrue("A reload could bring the removed exception back", pendingFetches.isEmpty())
        assertEquals(0, navigateUps)
    }

    @Test
    fun `tapping a removed exception again does nothing`() {
        loadWith(mozilla, example)

        controller.remove(item(mozilla))
        controller.remove(item(mozilla))

        assertEquals(listOf(mozilla), removed)
        assertEquals(1, recordedRemovals)
    }

    @Test
    fun `a list fetched before a removal does not bring the removed exception back`() {
        loadWith(mozilla, example)
        controller.load()

        controller.remove(item(mozilla))
        pendingFetches.removeAt(0)(listOf(mozilla, example))
        controller.remove(item(mozilla))

        assertEquals(listOf(example), controller.exceptions)
        assertEquals(listOf(mozilla), removed)
        assertEquals(1, recordedRemovals)
    }

    @Test
    fun `a list fetched after a removal is shown`() {
        loadWith(mozilla, example)

        controller.remove(item(mozilla))
        loadWith(example)

        assertEquals(listOf(example), controller.exceptions)
    }

    @Test
    fun `quickly removing the last exceptions removes each once and leaves once`() {
        loadWith(mozilla, example)

        controller.remove(item(mozilla))
        controller.remove(item(example))

        assertEquals(listOf(mozilla, example), removed)
        assertEquals(2, recordedRemovals)
        assertEquals(1, navigateUps)
    }

    @Test
    fun `removing all records the number of exceptions and leaves once done`() {
        loadWith(mozilla, example)

        controller.removeAll()

        assertTrue(controller.isRemovingAll)
        assertEquals(0, navigateUps)

        pendingRemoveAll!!()

        assertEquals(listOf(2), recordedRemoveAllCounts)
        assertEquals(1, navigateUps)
    }

    @Test
    fun `all exceptions can be removed only once loaded and until removing them`() {
        assertFalse(controller.canRemoveAll)

        loadWith(mozilla, example)
        assertTrue(controller.canRemoveAll)

        controller.removeAll()
        assertFalse(controller.canRemoveAll)
    }

    @Test
    fun `removing all before the exceptions are loaded is ignored`() {
        controller.load()

        controller.removeAll()
        pendingFetches.removeAt(0)(listOf(mozilla, example))

        assertNull(pendingRemoveAll)
        assertEquals(listOf(mozilla, example), controller.exceptions)
        assertTrue(recordedRemoveAllCounts.isEmpty())
    }

    @Test
    fun `removing an exception while removing all is ignored`() {
        loadWith(mozilla, example)

        controller.removeAll()
        controller.remove(item(mozilla))

        assertTrue(removed.isEmpty())
        assertEquals(0, recordedRemovals)
    }

    @Test
    fun `a list loaded while removing all is ignored and the screen is left once`() {
        loadWith(mozilla, example)
        controller.load()

        controller.removeAll()
        pendingFetches.removeAt(0)(emptyList())
        pendingRemoveAll!!()

        assertEquals(listOf(mozilla, example), controller.exceptions)
        assertEquals(1, navigateUps)
    }

    @Test
    fun `a removal and an empty load finishing together leave the screen once`() {
        loadWith(mozilla)
        controller.load()

        controller.remove(item(mozilla))
        pendingFetches.removeAt(0)(emptyList())

        assertEquals(1, navigateUps)
    }
}
