/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import mozilla.components.compose.base.theme.animation.AcornMotion
import mozilla.components.compose.base.theme.layout.AcornLayout
import mozilla.components.compose.base.theme.layout.AcornWindowSize

/**
 * A top-level Composable wrapper used to access Acorn Theming tokens.
 *
 * @param colors The [AcornColors] theme to use.
 * @param colorScheme The [ColorScheme] to use.
 * @param gradients The [AcornGradientScheme] palette to use.
 * @param content The children composables to be laid out.
 */
@Composable
fun AcornTheme(
    colors: AcornColors = getAcornColors(),
    colorScheme: ColorScheme = getAcornColorScheme(),
    gradients: AcornGradientScheme = getAcornGradients(),
    content: @Composable () -> Unit,
) {
    ProvideAcornTokens(
        colors = colors,
        gradients = gradients,
    ) {
        MaterialTheme(
            colorScheme = colorScheme,
            shapes = AcornShapes,
        ) {
            val textSelectionColors =
                TextSelectionColors(
                    handleColor = colorScheme.primary,
                    backgroundColor = colors.selectedText,
                )

            // `LocalTextSelectionColors` needs to be overridden here, inside `MaterialTheme`,
            // not in `ProvideAcornTokens`. Otherwise, `MaterialTheme` provides its own
            // `LocalTextSelectionColors` default below `ProvideAcornTokens`, shadowing the
            // override. Note: any nested `MaterialTheme(colorScheme = ...)` calls deeper in the
            // tree will still shadow the `LocalTextSelectionColors`.
            CompositionLocalProvider(
                // Overrides all the text selection colors for all text fields.
                LocalTextSelectionColors provides textSelectionColors,
                content = content,
            )
        }
    }
}

/**
 * A top-level Composable wrapper used to access Acorn Theming tokens for a given [Theme].
 *
 * @param theme The [Theme] whose colors, color scheme and gradients are applied.
 * @param content The children composables to be laid out.
 */
@Composable
fun AcornTheme(
    theme: Theme,
    content: @Composable () -> Unit,
) {
    AcornTheme(
        colors =
            when (theme) {
                Theme.Light -> lightColorPalette
                Theme.Dark -> darkColorPalette
                Theme.Oled -> oledColorPalette
                Theme.Private -> privateColorPalette
            },
        colorScheme =
            when (theme) {
                Theme.Light -> acornLightColorScheme()
                Theme.Dark -> acornDarkColorScheme()
                Theme.Oled -> acornOledColorScheme()
                Theme.Private -> acornPrivateColorScheme()
            },
        gradients =
            when (theme) {
                Theme.Light -> lightAcornGradientScheme
                Theme.Dark -> darkAcornGradientScheme
                Theme.Oled -> oledAcornGradientScheme
                Theme.Private -> privateAcornGradientScheme
            },
        content = content,
    )
}

@Composable
@ReadOnlyComposable
private fun getAcornColors() =
    if (isSystemInDarkTheme()) {
        darkColorPalette
    } else {
        lightColorPalette
    }

@Composable
@ReadOnlyComposable
private fun getAcornColorScheme(): ColorScheme =
    if (isSystemInDarkTheme()) {
        acornDarkColorScheme()
    } else {
        acornLightColorScheme()
    }

@Composable
@ReadOnlyComposable
private fun getAcornGradients(): AcornGradientScheme =
    if (isSystemInDarkTheme()) {
        darkAcornGradientScheme
    } else {
        lightAcornGradientScheme
    }

/** Provides access to the Acorn design system tokens. */
object AcornTheme {
    val colors: AcornColors
        @Composable @ReadOnlyComposable get() = localAcornColors.current

    val typography: AcornTypography
        get() = defaultTypography

    val layout: AcornLayout
        @Composable @ReadOnlyComposable get() = localLayout.current

    val windowSize: AcornWindowSize
        @Composable @ReadOnlyComposable get() = localWindowSize.current

    val gradients: AcornGradientScheme
        @Composable @ReadOnlyComposable get() = localAcornGradients.current

    val motion: AcornMotion
        get() = AcornMotion
}

/**
 * This function is used to set the current value of [localWindowSize], [localLayout], [localAcornColors], and
 * [localAcornGradients].
 */
@Composable
private fun ProvideAcornTokens(
    windowSize: AcornWindowSize = AcornWindowSize.getWindowSize(),
    colors: AcornColors,
    gradients: AcornGradientScheme,
    content: @Composable () -> Unit,
) {
    val layout =
        remember(windowSize) {
            AcornLayout.fromWindowSize(windowSize = windowSize)
        }
    val colorPalette = remember {
        // Explicitly creating a new object here so we don't mutate the initial [colors]
        // provided, and overwrite the values set in it.
        colors.copy()
    }
    colorPalette.update(colors)

    CompositionLocalProvider(
        localWindowSize provides windowSize,
        localLayout provides layout,
        localAcornColors provides colorPalette,
        localAcornGradients provides gradients,
        content = content,
    )
}

/**
 * CompositionLocal that provides the current Acorn color palette to the Compose tree.
 *
 * Defaults to [lightColorPalette]. This value is typically set by [AcornTheme] at the root of your application. To
 * access the active palette, use [AcornTheme.colors].
 */
val localAcornColors = staticCompositionLocalOf {
    lightColorPalette
}

private val localWindowSize = staticCompositionLocalOf {
    AcornWindowSize.Small
}

private val localLayout = staticCompositionLocalOf {
    AcornLayout.fromWindowSize(windowSize = AcornWindowSize.Small)
}
