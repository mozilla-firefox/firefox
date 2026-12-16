/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.intent

import android.content.Intent
import androidx.navigation.NavController
import io.mockk.Called
import io.mockk.mockk
import io.mockk.verify
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.HomeActivity
import org.mozilla.fenix.NavGraphDirections
import org.mozilla.fenix.utils.Settings
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class OpenAppIconSettingsIntentProcessorTest {

    private val navController: NavController = mockk(relaxed = true)
    private val out: Intent = mockk(relaxed = true)
    private val settings: Settings = mockk()
    private val processor = OpenAppIconSettingsIntentProcessor()

    @Test
    fun `GIVEN an intent without the extra WHEN it is processed THEN nothing should happen`() {
        assertFalse(processor.process(Intent(), navController, out, settings))

        verify { navController wasNot Called }
        verify { out wasNot Called }
    }

    @Test
    fun `GIVEN an intent with the extra WHEN it is processed THEN navigates to the app icon selection fragment`() {
        val intent = Intent().apply { putExtra(HomeActivity.OPEN_APP_ICON_SETTINGS, true) }

        assertTrue(processor.process(intent, navController, out, settings))

        verify { navController.navigate(NavGraphDirections.actionGlobalAppIconSelectionFragment(), null) }
        verify { out.removeExtra(HomeActivity.OPEN_APP_ICON_SETTINGS) }
    }
}
