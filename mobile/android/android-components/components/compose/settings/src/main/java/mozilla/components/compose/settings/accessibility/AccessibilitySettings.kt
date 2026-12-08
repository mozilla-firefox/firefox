/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.settings.accessibility

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import mozilla.components.compose.base.list.SwitchListItem
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.settings.R
import mozilla.components.concept.engine.Settings

private const val PERCENT = 100f

/**
 * Settings that change the font size and zoom behavior of websites.
 *
 * @param engineSettings The engine [Settings] that are read and updated by this screen.
 * @param initialFontSizeFactor The saved font size factor, where 1 is 100%. The engine reports no factor while
 *   automatic font sizing is on, so the caller supplies it.
 * @param settingChanged [AccessibilitySettingChanged] that is called after a setting changed.
 * @param modifier [Modifier] to be applied to the layout.
 */
@Composable
fun AccessibilitySettings(
    engineSettings: Settings,
    initialFontSizeFactor: Float,
    settingChanged: AccessibilitySettingChanged,
    modifier: Modifier = Modifier,
) {
    var useAutoSize by remember(engineSettings) { mutableStateOf(engineSettings.automaticFontSizeAdjustment) }
    var sliderValue by remember(initialFontSizeFactor) { mutableFloatStateOf(initialFontSizeFactor * PERCENT) }
    var forceZoom by remember(engineSettings) { mutableStateOf(engineSettings.forceUserScalableContent) }

    Column(modifier = modifier.verticalScroll(rememberScrollState())) {
        SwitchListItem(
            label = stringResource(R.string.preference_accessibility_auto_size),
            checked = useAutoSize,
            maxLabelLines = Int.MAX_VALUE,
            description = stringResource(R.string.preference_accessibility_auto_size_summary),
            maxDescriptionLines = Int.MAX_VALUE,
            showSwitchAfter = true,
            onClick = { enabled ->
                useAutoSize = enabled
                engineSettings.automaticFontSizeAdjustment = enabled
                if (!enabled) {
                    engineSettings.fontSizeFactor = sliderValue / PERCENT
                    settingChanged.onFontSizeFactorChanged(sliderValue / PERCENT)
                }
                settingChanged.onAutoSizeChanged(enabled)
            },
        )

        HorizontalDivider()

        FontSizePreference(
            isEnabled = !useAutoSize,
            value = sliderValue,
            contentPadding =
                PaddingValues(
                    horizontal = AcornTheme.layout.space.dynamic200,
                    vertical = AcornTheme.layout.space.static200,
                ),
            onValueChange = { sliderValue = it },
            onValueChangeFinished = {
                // GeckoView does not accept a font size factor while automatic font sizing is enabled.
                if (!useAutoSize) {
                    engineSettings.fontSizeFactor = sliderValue / PERCENT
                    settingChanged.onFontSizeFactorChanged(sliderValue / PERCENT)
                }
            },
        )

        HorizontalDivider()

        SwitchListItem(
            label = stringResource(R.string.preference_accessibility_force_enable_zoom),
            checked = forceZoom,
            maxLabelLines = Int.MAX_VALUE,
            description = stringResource(R.string.preference_accessibility_force_enable_zoom_summary),
            maxDescriptionLines = Int.MAX_VALUE,
            showSwitchAfter = true,
            onClick = { enabled ->
                forceZoom = enabled
                engineSettings.forceUserScalableContent = enabled
                settingChanged.onForceZoomChanged(enabled)
            },
        )
    }
}
