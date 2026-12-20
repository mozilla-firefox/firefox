/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import mozilla.components.compose.base.theme.ContainerColorStack
import mozilla.components.compose.base.theme.PreviewThemeProvider
import mozilla.components.compose.base.theme.Theme
import mozilla.components.ui.colors.NovaColors

/** Represents the complete palette of colors available for tab groups. */
data class TabGroupColorPalette(
    val yellow: TabGroupColors,
    val orange: TabGroupColors,
    val red: TabGroupColors,
    val pink: TabGroupColors,
    val purple: TabGroupColors,
    val blue: TabGroupColors,
    val cyan: TabGroupColors,
    val green: TabGroupColors,
    val grey: TabGroupColors,
) {
    companion object {
        val lightPalette =
            TabGroupColorPalette(
                yellow = TabGroupColors(primary = NovaColors.Yellow50, onPrimary = NovaColors.White),
                orange = TabGroupColors(primary = NovaColors.Orange50, onPrimary = NovaColors.White),
                red = TabGroupColors(primary = NovaColors.Red50, onPrimary = NovaColors.White),
                pink = TabGroupColors(primary = NovaColors.Pink50, onPrimary = NovaColors.White),
                purple = TabGroupColors(primary = NovaColors.Violet50, onPrimary = NovaColors.White),
                blue = TabGroupColors(primary = NovaColors.Blue50, onPrimary = NovaColors.White),
                cyan = TabGroupColors(primary = NovaColors.Cyan50, onPrimary = NovaColors.White),
                green = TabGroupColors(primary = NovaColors.Green50, onPrimary = NovaColors.White),
                grey = TabGroupColors(primary = NovaColors.Gray50, onPrimary = NovaColors.White),
            )

        val darkPalette =
            TabGroupColorPalette(
                yellow = TabGroupColors(primary = NovaColors.Yellow30, onPrimary = NovaColors.Yellow90),
                orange = TabGroupColors(primary = NovaColors.Orange30, onPrimary = NovaColors.Orange90),
                red = TabGroupColors(primary = NovaColors.Red30, onPrimary = NovaColors.Red90),
                pink = TabGroupColors(primary = NovaColors.Pink30, onPrimary = NovaColors.Pink90),
                purple = TabGroupColors(primary = NovaColors.Violet30, onPrimary = NovaColors.Violet90),
                blue = TabGroupColors(primary = NovaColors.Blue30, onPrimary = NovaColors.Blue90),
                cyan = TabGroupColors(primary = NovaColors.Cyan30, onPrimary = NovaColors.Cyan90),
                green = TabGroupColors(primary = NovaColors.Green30, onPrimary = NovaColors.Green90),
                grey = TabGroupColors(primary = NovaColors.Gray40, onPrimary = NovaColors.Gray90),
            )

        val privatePalette = darkPalette

        val oledPalette =
            TabGroupColorPalette(
                yellow = TabGroupColors(primary = NovaColors.Yellow70, onPrimary = NovaColors.Gray20),
                orange = TabGroupColors(primary = NovaColors.Orange70, onPrimary = NovaColors.Gray20),
                red = TabGroupColors(primary = NovaColors.Red70, onPrimary = NovaColors.Gray20),
                pink = TabGroupColors(primary = NovaColors.Pink70, onPrimary = NovaColors.Gray20),
                purple = TabGroupColors(primary = NovaColors.Violet70, onPrimary = NovaColors.Gray20),
                blue = TabGroupColors(primary = NovaColors.Blue70, onPrimary = NovaColors.Gray20),
                cyan = TabGroupColors(primary = NovaColors.Cyan70, onPrimary = NovaColors.Gray20),
                green = TabGroupColors(primary = NovaColors.Green70, onPrimary = NovaColors.Gray20),
                grey = TabGroupColors(primary = NovaColors.Gray60, onPrimary = NovaColors.Gray20),
            )
    }
}

/**
 * Represents a single color pairing for a tab group.
 *
 * @property primary The main background color for the tab group indicator.
 * @property onPrimary The color used for elements drawn on top of the primary color.
 */
data class TabGroupColors(
    val primary: Color,
    val onPrimary: Color,
)

internal val localTabGroupColors = staticCompositionLocalOf {
    TabGroupColorPalette.lightPalette
}

/** Preview showcasing the tab group colors across all supported themes. */
@Preview(widthDp = 1050, showBackground = true)
@Composable
private fun TabGroupColorsPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    TabGroupColorsGrid(theme = theme)
}

/** Shared helper to render the color grid so we don't repeat the layout code for every theme preview. */
@Composable
private fun TabGroupColorsGrid(theme: Theme) {
    FirefoxTheme(theme = theme) {
        val tabColors = FirefoxTheme.tabGroupColors

        Column(
            modifier =
                Modifier.background(MaterialTheme.colorScheme.background).padding(FirefoxTheme.layout.space.static200)
        ) {
            Text(
                text = "Tab Group Colors",
                style = MaterialTheme.typography.displayMedium,
                color = MaterialTheme.colorScheme.onBackground,
            )

            Spacer(Modifier.height(FirefoxTheme.layout.space.static300))

            Row(horizontalArrangement = Arrangement.spacedBy(FirefoxTheme.layout.space.static50)) {
                ContainerColorStack(
                    color1 = tabColors.yellow.primary,
                    color2 = tabColors.yellow.onPrimary,
                    color3 = tabColors.orange.primary,
                    color4 = tabColors.orange.onPrimary,
                    color1Name = "Yellow",
                    color2Name = "onYellow",
                    color3Name = "Orange",
                    color4Name = "onOrange",
                )

                ContainerColorStack(
                    color1 = tabColors.red.primary,
                    color2 = tabColors.red.onPrimary,
                    color3 = tabColors.pink.primary,
                    color4 = tabColors.pink.onPrimary,
                    color1Name = "Red",
                    color2Name = "onRed",
                    color3Name = "Pink",
                    color4Name = "onPink",
                )

                ContainerColorStack(
                    color1 = tabColors.purple.primary,
                    color2 = tabColors.purple.onPrimary,
                    color3 = tabColors.blue.primary,
                    color4 = tabColors.blue.onPrimary,
                    color1Name = "Purple",
                    color2Name = "onPurple",
                    color3Name = "Blue",
                    color4Name = "onBlue",
                )

                ContainerColorStack(
                    color1 = tabColors.cyan.primary,
                    color2 = tabColors.cyan.onPrimary,
                    color3 = tabColors.green.primary,
                    color4 = tabColors.green.onPrimary,
                    color1Name = "Cyan",
                    color2Name = "onCyan",
                    color3Name = "Green",
                    color4Name = "onGreen",
                )

                ContainerColorStack(
                    color1 = tabColors.grey.primary,
                    color2 = tabColors.grey.onPrimary,
                    color3 = Color.Transparent,
                    color4 = Color.Transparent,
                    color1Name = "Grey",
                    color2Name = "onGrey",
                    color3Name = "",
                    color4Name = "",
                )
            }
        }
    }
}
