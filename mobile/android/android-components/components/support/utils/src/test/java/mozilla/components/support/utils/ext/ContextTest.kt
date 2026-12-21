/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.support.utils.ext

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.view.Window
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.support.test.mock
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.doReturn

@RunWith(AndroidJUnit4::class)
class ContextTest {

    @Test
    fun `GIVEN an ancestor context is an Activity WHEN asking for the Window THEN return the Activity Window`() {
        val window: Window = mock()
        val activity: Activity = mock()
        doReturn(window).`when`(activity).window
        val context: ContextWrapper = mock()
        doReturn(activity).`when`(context).baseContext

        val result = context.getActivityWindow()

        assertEquals(window, result)
    }

    @Test
    fun `GIVEN no ancestor context is an Activity WHEN asking for the Window THEN return null`() {
        val context: ContextWrapper = mock()
        doReturn(mock<Context>()).`when`(context).baseContext

        val result = context.getActivityWindow()

        assertNull(result)
    }
}
