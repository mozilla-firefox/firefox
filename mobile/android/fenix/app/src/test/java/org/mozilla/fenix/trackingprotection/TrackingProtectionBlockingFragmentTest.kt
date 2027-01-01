/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.createAddedTestFragmentInNavHostActivity

@RunWith(AndroidJUnit4::class)
class TrackingProtectionBlockingFragmentTest {

    @Test
    fun `WHEN the screen is resumed THEN the activity title is the name of the mode`() {
        TrackingProtectionMode.entries.forEach { mode ->
            val fragment = createAddedTestFragmentInNavHostActivity {
                TrackingProtectionBlockingFragment().apply {
                    arguments = TrackingProtectionBlockingFragmentArgs(protectionMode = mode).toBundle()
                }
            }

            assertEquals(testContext.getString(mode.titleRes), fragment.requireActivity().title)
        }
    }
}
