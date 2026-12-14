/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.settings.accessibility

import android.content.Context
import androidx.compose.foundation.layout.height
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.settings.R
import mozilla.components.concept.engine.DefaultSettings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AccessibilitySettingsTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val forceZoomLabel = context.getString(R.string.preference_accessibility_force_enable_zoom)
    private val autoSizeLabel = context.getString(R.string.preference_accessibility_auto_size)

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

    @Test
    fun `GIVEN automatic font sizing is on WHEN it is switched off THEN the saved factor is applied and only onAutoSizeChanged is called`() {
        val engineSettings = DefaultSettings(automaticFontSizeAdjustment = true)
        val settingChanged = RecordingSettingChanged()
        composeTestRule.setContent {
            AccessibilitySettings(
                engineSettings = engineSettings,
                initialFontSizeFactor = 1.5f,
                settingChanged = settingChanged,
            )
        }

        composeTestRule.onNodeWithText(autoSizeLabel).performClick()

        assertEquals(false, engineSettings.automaticFontSizeAdjustment)
        assertEquals(1.5f, engineSettings.fontSizeFactor)
        assertEquals(false, settingChanged.autoSizeEnabled)
        assertNull(settingChanged.fontSizeFactor)
        assertNull(settingChanged.forceZoomEnabled)
    }

    @Test
    fun `GIVEN automatic font sizing is off WHEN the slider is set through its accessibility action THEN the new factor is reported`() {
        val engineSettings = DefaultSettings(automaticFontSizeAdjustment = false, fontSizeFactor = 1f)
        val settingChanged = RecordingSettingChanged()
        composeTestRule.setContent {
            AccessibilitySettings(
                engineSettings = engineSettings,
                initialFontSizeFactor = 1f,
                settingChanged = settingChanged,
            )
        }

        composeTestRule.onNodeWithTag("fontSizeSlider").performSemanticsAction(SemanticsActions.SetProgress) {
            assertTrue(it(150f))
        }

        assertEquals(1.5f, engineSettings.fontSizeFactor)
        assertEquals(1.5f, settingChanged.fontSizeFactor)
        assertNull(settingChanged.autoSizeEnabled)
        assertNull(settingChanged.forceZoomEnabled)
    }

    private fun setShortContent(itemToScrollTo: AccessibilitySettingsItem?) {
        composeTestRule.setContent {
            AccessibilitySettings(
                engineSettings = DefaultSettings(),
                initialFontSizeFactor = 1f,
                settingChanged = RecordingSettingChanged(),
                modifier = Modifier.height(SHORT_SCREEN_HEIGHT.dp),
                itemToScrollTo = itemToScrollTo,
            )
        }
    }

    private class RecordingSettingChanged : AccessibilitySettingChanged {
        var autoSizeEnabled: Boolean? = null
        var fontSizeFactor: Float? = null
        var forceZoomEnabled: Boolean? = null

        override fun onAutoSizeChanged(enabled: Boolean) {
            autoSizeEnabled = enabled
        }

        override fun onFontSizeFactorChanged(factor: Float) {
            fontSizeFactor = factor
        }

        override fun onForceZoomChanged(enabled: Boolean) {
            forceZoomEnabled = enabled
        }
    }

    private companion object {
        const val SHORT_SCREEN_HEIGHT = 120
    }
}
