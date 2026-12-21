/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.modifier

import android.os.Build
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
class SafeImePaddingTest {
    private val base = Modifier.height(1.dp)

    @Test
    @Config(sdk = [Build.VERSION_CODES.S_V2])
    fun `safeImePadding adds no padding below Android 13`() {
        assertSame(base, base.safeImePadding())
    }

    @Test
    @Config(sdk = [Build.VERSION_CODES.TIRAMISU])
    fun `safeImePadding adds the keyboard padding from Android 13`() {
        assertEquals(base.imePadding(), base.safeImePadding())
    }

    @Test
    fun `safeImePadding adds the keyboard padding on the latest Android version`() {
        assertEquals(base.imePadding(), base.safeImePadding())
    }
}
