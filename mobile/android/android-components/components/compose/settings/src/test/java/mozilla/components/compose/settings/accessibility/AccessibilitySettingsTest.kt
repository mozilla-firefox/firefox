/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.settings.accessibility

import android.content.Context
import androidx.compose.foundation.layout.height
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.settings.R
import mozilla.components.concept.engine.DefaultSettings
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AccessibilitySettingsTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val forceZoomLabel =
        ApplicationProvider.getApplicationContext<Context>()
            .getString(R.string.preference_accessibility_force_enable_zoom)

    @Test
    fun `GIVEN a short screen and no item to scroll to WHEN shown THEN the force zoom item is below the fold`() {
        setShortContent(itemToScrollTo = null)

        composeTestRule.onNodeWithText(forceZoomLabel).assertIsNotDisplayed()
    }

    @Test
    fun `GIVEN a short screen WHEN shown with force zoom as the item to scroll to THEN it is scrolled into view`() {
        setShortContent(itemToScrollTo = AccessibilitySettingsItem.FORCE_ZOOM)

        composeTestRule.onNodeWithText(forceZoomLabel).assertIsDisplayed()
    }

    private fun setShortContent(itemToScrollTo: AccessibilitySettingsItem?) {
        composeTestRule.setContent {
            AccessibilitySettings(
                engineSettings = DefaultSettings(),
                initialFontSizeFactor = 1f,
                settingChanged = NoOpSettingChanged,
                modifier = Modifier.height(SHORT_SCREEN_HEIGHT.dp),
                itemToScrollTo = itemToScrollTo,
            )
        }
    }

    private object NoOpSettingChanged : AccessibilitySettingChanged {
        override fun onAutoSizeChanged(enabled: Boolean) = Unit

        override fun onFontSizeFactorChanged(factor: Float) = Unit

        override fun onForceZoomChanged(enabled: Boolean) = Unit
    }

    private companion object {
        const val SHORT_SCREEN_HEIGHT = 120
    }
}
