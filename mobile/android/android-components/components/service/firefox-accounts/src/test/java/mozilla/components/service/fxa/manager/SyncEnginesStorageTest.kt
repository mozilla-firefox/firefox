/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.fxa.manager

import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.concept.sync.SyncEngine
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyncEnginesStorageTest {
    @Test
    fun `sync engine storage basics`() {
        val store = SyncEnginesStorage(testContext)
        assertEquals(emptyMap<SyncEngine, Boolean>(), store.getStatus())

        store.setStatus(SyncEngine.Bookmarks, false)
        assertEquals(mapOf(SyncEngine.Bookmarks to false), store.getStatus())

        store.setStatus(SyncEngine.Bookmarks, true)
        assertEquals(mapOf(SyncEngine.Bookmarks to true), store.getStatus())

        store.setStatus(SyncEngine.Passwords, false)
        assertEquals(mapOf(SyncEngine.Bookmarks to true, SyncEngine.Passwords to false), store.getStatus())

        store.setStatus(SyncEngine.Bookmarks, false)
        assertEquals(mapOf(SyncEngine.Bookmarks to false, SyncEngine.Passwords to false), store.getStatus())

        store.setStatus(SyncEngine.Other("test"), true)
        assertEquals(
            mapOf(
                SyncEngine.Bookmarks to false,
                SyncEngine.Passwords to false,
                SyncEngine.Other("test") to true,
            ),
            store.getStatus(),
        )

        store.clear()
        assertTrue(store.getStatus().isNullOrEmpty())
    }

    @Test
    fun `with no choices made, every engine is enabled`() {
        val store = SyncEnginesStorage(testContext)
        assertTrue(store.isEnabled(SyncEngine.Passwords))
        assertNull(store.enabledEngines())
    }

    @Test
    fun `once choices are made, engines without one are disabled`() {
        val store = SyncEnginesStorage(testContext)
        store.setStatus(SyncEngine.Passwords, false)
        store.setStatus(SyncEngine.Tabs, true)
        assertFalse(store.isEnabled(SyncEngine.Passwords))
        assertTrue(store.isEnabled(SyncEngine.Tabs))
        assertFalse(store.isEnabled(SyncEngine.Bookmarks))
        assertEquals(listOf(SyncEngine.Tabs), store.enabledEngines())
    }

    @Test
    fun `setDeviceStatus enables the other engines on the first choice`() {
        val store = SyncEnginesStorage(testContext)
        store.setDeviceStatus(SyncEngine.Passwords, false, supportedEngines)
        assertEquals(
            mapOf(SyncEngine.Bookmarks to true, SyncEngine.Passwords to false, SyncEngine.Tabs to true),
            store.getStatus(),
        )

        store.setStatus(SyncEngine.Tabs, false)
        store.setDeviceStatus(SyncEngine.Passwords, true, supportedEngines)
        assertEquals(
            mapOf(SyncEngine.Bookmarks to true, SyncEngine.Passwords to true, SyncEngine.Tabs to false),
            store.getStatus(),
        )
    }

    @Test
    fun `account choices are adopted only when no choices were made`() {
        val store = SyncEnginesStorage(testContext)
        store.maybeAdoptAccountChoices(listOf("passwords", "addons"), supportedEngines)
        assertEquals(
            mapOf(SyncEngine.Bookmarks to true, SyncEngine.Passwords to false, SyncEngine.Tabs to true),
            store.getStatus(),
        )

        store.maybeAdoptAccountChoices(listOf("bookmarks"), supportedEngines)
        assertEquals(
            mapOf(SyncEngine.Bookmarks to true, SyncEngine.Passwords to false, SyncEngine.Tabs to true),
            store.getStatus(),
        )
    }

    private val supportedEngines = setOf(SyncEngine.Bookmarks, SyncEngine.Passwords, SyncEngine.Tabs)
}
