/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.shortcut

import android.content.Intent
import android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK
import android.content.Intent.FLAG_ACTIVITY_NEW_TASK
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class StaticShortcutIntentProcessorTest {

    private var telemetryCount = 0
    private val processor = StaticShortcutIntentProcessor(TEST_ACTION, TEST_EXTRA) { telemetryCount++ }

    @Test
    fun `GIVEN an intent with another action WHEN it is processed THEN it is not handled`() {
        val intent = Intent("other-action")

        assertFalse(processor.process(intent))
        assertFalse(intent.hasExtra(TEST_EXTRA))
        assertEquals(0, intent.flags)
        assertEquals(0, telemetryCount)
    }

    @Test
    fun `GIVEN an intent without an action WHEN it is processed THEN it is not handled`() {
        val intent = Intent()

        assertFalse(processor.process(intent))
        assertFalse(intent.hasExtra(TEST_EXTRA))
        assertEquals(0, telemetryCount)
    }

    @Test
    fun `GIVEN an intent with the shortcut action WHEN it is processed THEN it adds the extra and task flags`() {
        val intent = Intent(TEST_ACTION)

        assertTrue(processor.process(intent))
        assertTrue(intent.getBooleanExtra(TEST_EXTRA, false))
        assertEquals(FLAG_ACTIVITY_NEW_TASK or FLAG_ACTIVITY_CLEAR_TASK, intent.flags)
    }

    @Test
    fun `GIVEN an intent with the shortcut action WHEN it is processed THEN it records telemetry once`() {
        processor.process(Intent(TEST_ACTION))

        assertEquals(1, telemetryCount)
    }

    companion object {
        private const val TEST_ACTION = "test-action"
        private const val TEST_EXTRA = "test-extra"
    }
}
