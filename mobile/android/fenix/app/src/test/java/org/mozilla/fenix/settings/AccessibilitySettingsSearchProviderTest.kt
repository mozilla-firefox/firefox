/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import mozilla.components.compose.settings.accessibility.AccessibilitySettingsItem
import mozilla.components.support.test.robolectric.testContext
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.settings.settingssearch.PreferenceFileInformation

@RunWith(AndroidJUnit4::class)
class AccessibilitySettingsSearchProviderTest {
    @Test
    fun `WHEN search items are requested THEN the accessibility settings are returned`() {
        val items = AccessibilitySettingsSearchProvider.getSearchItems(testContext)

        assertEquals(
            expected =
                listOf(
                    testContext.getString(R.string.pref_key_accessibility_auto_size),
                    testContext.getString(R.string.pref_key_accessibility_font_scale),
                    testContext.getString(R.string.pref_key_accessibility_force_enable_zoom),
                ),
            actual = items.map { it.preferenceKey },
        )
        assertTrue(items.all { it.preferenceFileInformation == PreferenceFileInformation.AccessibilityPreferences })
        assertTrue(items.all { it.title.isNotBlank() && it.summary.isNotBlank() })
    }

    @Test
    fun `WHEN a search item key is mapped THEN the matching accessibility settings item is returned`() {
        val items =
            AccessibilitySettingsSearchProvider.getSearchItems(testContext).map {
                AccessibilitySettingsSearchProvider.itemForPreferenceKey(testContext, it.preferenceKey)
            }

        assertEquals(
            expected =
                listOf(
                    AccessibilitySettingsItem.AUTO_SIZE,
                    AccessibilitySettingsItem.FONT_SIZE,
                    AccessibilitySettingsItem.FORCE_ZOOM,
                ),
            actual = items,
        )
    }

    @Test
    fun `WHEN the key is null or unknown THEN no accessibility settings item is returned`() {
        assertNull(AccessibilitySettingsSearchProvider.itemForPreferenceKey(testContext, null))
        assertNull(AccessibilitySettingsSearchProvider.itemForPreferenceKey(testContext, "unknown"))
    }
}
