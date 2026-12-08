/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.theme

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AcornThemeTest {

    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `WHEN the theme is Light THEN the light tokens are provided`() {
        assertThemeProvides(Theme.Light, lightColorPalette, acornLightColorScheme(), lightAcornGradientScheme)
    }

    @Test
    fun `WHEN the theme is Dark THEN the dark tokens are provided`() {
        assertThemeProvides(Theme.Dark, darkColorPalette, acornDarkColorScheme(), darkAcornGradientScheme)
    }

    @Test
    fun `WHEN the theme is Oled THEN the OLED tokens are provided`() {
        assertThemeProvides(Theme.Oled, oledColorPalette, acornOledColorScheme(), oledAcornGradientScheme)
    }

    @Test
    fun `WHEN the theme is Private THEN the private tokens are provided`() {
        assertThemeProvides(Theme.Private, privateColorPalette, acornPrivateColorScheme(), privateAcornGradientScheme)
    }

    private fun assertThemeProvides(
        theme: Theme,
        expectedColors: AcornColors,
        expectedColorScheme: ColorScheme,
        expectedGradients: AcornGradientScheme,
    ) {
        lateinit var colors: AcornColors
        lateinit var colorScheme: ColorScheme
        lateinit var gradients: AcornGradientScheme

        composeTestRule.setContent {
            AcornTheme(theme) {
                colors = AcornTheme.colors
                colorScheme = MaterialTheme.colorScheme
                gradients = AcornTheme.gradients
            }
        }
        composeTestRule.waitForIdle()

        assertEquals(expectedColors.surfaceDimVariant, colors.surfaceDimVariant)
        assertEquals(expectedColors.selectedText, colors.selectedText)
        assertEquals(expectedColorScheme.surface, colorScheme.surface)
        assertEquals(expectedColorScheme.primary, colorScheme.primary)
        assertEquals(expectedGradients, gradients)
    }
}
