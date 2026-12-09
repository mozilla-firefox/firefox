/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.support.remotesettings

import android.content.pm.PackageManager
import java.util.Locale
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

@RunWith(RobolectricTestRunner::class)
class AppContextTest {
    @Test
    fun `GIVEN a context THEN generateAppContext() produces correct locale strings`() {
        val codesToCheck =
            listOf(
                "en-US",
                "pt-BR",
                "en-US-boont", // https://en.wikipedia.org/wiki/Boontling
            )
        for (code in codesToCheck) {
            val locale = Locale.forLanguageTag(code)
            assertEquals(code, generateAppContext(testContext, "release", true, locale).locale)
        }
    }

    @Test
    fun `GIVEN a phone THEN generateAppContext() reports the phone form factor`() {
        assertEquals("phone", generateAppContext(testContext, "release", false).formFactor)
    }

    @Test
    fun `GIVEN a large screen THEN generateAppContext() reports the tablet form factor`() {
        assertEquals("tablet", generateAppContext(testContext, "release", true).formFactor)
    }

    @Test
    fun `GIVEN an Android Automotive device THEN generateAppContext() reports the car form factor`() {
        shadowOf(testContext.packageManager).setSystemFeature(PackageManager.FEATURE_AUTOMOTIVE, true)

        assertEquals("car", generateAppContext(testContext, "release", false).formFactor)
        assertEquals("car", generateAppContext(testContext, "release", true).formFactor)
    }
}
