/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.intent

import android.content.Intent
import androidx.navigation.NavController
import io.mockk.Called
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.HomeActivity
import org.mozilla.fenix.NavGraphDirections
import org.mozilla.fenix.shortcut.StaticShortcutIntentProcessor
import org.mozilla.fenix.utils.Settings
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class OpenPasswordManagerIntentProcessorTest {

    private lateinit var activity: HomeActivity
    private lateinit var navController: NavController
    private lateinit var out: Intent
    private lateinit var processor: OpenPasswordManagerIntentProcessor
    private val settings: Settings = mockk()

    @Before
    fun setup() {
        activity = mockk(relaxed = true)
        navController = mockk(relaxed = true)
        out = mockk(relaxed = true)
        processor = OpenPasswordManagerIntentProcessor()

        every { settings.isAutofillSupported } returns true
    }

    @Test
    fun `GIVEN a blank intent WHEN it is processed THEN nothing should happen`() {
        assertFalse(processor.process(Intent(), navController, out, settings))

        verify { activity wasNot Called }
        verify { navController wasNot Called }
        verify { out wasNot Called }
    }

    @Test
    fun `GIVEN an intent with wrong action WHEN it is processed THEN nothing should happen`() {
        val intent =
            Intent().apply {
                action = TEST_WRONG_ACTION
            }

        assertFalse(processor.process(intent, navController, out, settings))

        verify { activity wasNot Called }
        verify { navController wasNot Called }
        verify { out wasNot Called }
    }

    @Test
    fun `GIVEN an intent with correct action and extra boolean WHEN it is processed THEN navigates to password list fragment`() {
        val intent =
            Intent().apply {
                action = StaticShortcutIntentProcessor.ACTION_OPEN_PASSWORD_MANAGER
                putExtra(HomeActivity.OPEN_PASSWORD_MANAGER, true)
            }

        assertTrue(processor.process(intent, navController, out, settings))

        verify { navController.navigate(NavGraphDirections.actionLoginsListFragment(), null) }
        verify { out.removeExtra(HomeActivity.OPEN_PASSWORD_MANAGER) }
    }

    @Test
    fun `GIVEN autofill is unsupported WHEN the intent is processed THEN it does not navigate to the password list fragment`() {
        every { settings.isAutofillSupported } returns false

        val intent =
            Intent().apply {
                action = StaticShortcutIntentProcessor.ACTION_OPEN_PASSWORD_MANAGER
                putExtra(HomeActivity.OPEN_PASSWORD_MANAGER, true)
            }

        assertTrue(processor.process(intent, navController, out, settings))

        verify(exactly = 0) { navController.navigate(NavGraphDirections.actionLoginsListFragment(), null) }
        verify { out.removeExtra(HomeActivity.OPEN_PASSWORD_MANAGER) }
    }

    companion object {
        const val TEST_WRONG_ACTION = "test-action"
    }
}
