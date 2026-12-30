/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.theme

import android.content.res.Configuration
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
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

    @Test
    fun `WHEN the configuration changes without changing the theme THEN the unchanged content is not recomposed`() {
        var screenWidth by mutableIntStateOf(300)
        var contentCompositions = 0
        val onContentComposed: () -> Unit = { contentCompositions++ }

        composeTestRule.setContent {
            val configuration = Configuration(LocalConfiguration.current).apply { screenWidthDp = screenWidth }
            CompositionLocalProvider(LocalConfiguration provides configuration) {
                AcornTheme {
                    UnchangedContent(onContentComposed)
                }
            }
        }
        composeTestRule.waitForIdle()

        repeat(3) {
            screenWidth++
            composeTestRule.waitForIdle()
        }

        assertEquals(1, contentCompositions)
    }

    @Composable
    private fun UnchangedContent(onComposed: () -> Unit) {
        SideEffect(onComposed)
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
        assertSame(expectedColorScheme, colorScheme)
        assertEquals(expectedGradients, gradients)
    }
}
