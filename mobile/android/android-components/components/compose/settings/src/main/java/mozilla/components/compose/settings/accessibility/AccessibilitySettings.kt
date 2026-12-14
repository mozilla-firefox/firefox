/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.settings.accessibility

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.PreviewParameter
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.list.SwitchListItem
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.compose.settings.R
import mozilla.components.concept.engine.DefaultSettings
import mozilla.components.concept.engine.Settings

private const val PERCENT = 100f

/** The items of [AccessibilitySettings] that can be scrolled into view. */
enum class AccessibilitySettingsItem {
    AUTO_SIZE,
    FONT_SIZE,
    FORCE_ZOOM,
}

/**
 * Settings that change the font size and zoom behavior of websites.
 *
 * @param engineSettings The engine [Settings] that are read and updated by this screen.
 * @param initialFontSizeFactor The saved font size factor, where 1 is 100%. The engine reports no factor while
 *   automatic font sizing is on, so the caller supplies it.
 * @param settingChanged [AccessibilitySettingChanged] that is called after a setting changed.
 * @param modifier [Modifier] to be applied to the layout.
 * @param itemToScrollTo Optional [AccessibilitySettingsItem] to scroll into view when the screen is first shown.
 */
@Composable
fun AccessibilitySettings(
    engineSettings: Settings,
    initialFontSizeFactor: Float,
    settingChanged: AccessibilitySettingChanged,
    modifier: Modifier = Modifier,
    itemToScrollTo: AccessibilitySettingsItem? = null,
) {
    val bringIntoViewRequesters = remember {
        AccessibilitySettingsItem.entries.associateWith { BringIntoViewRequester() }
    }
    var hasScrolled by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(itemToScrollTo) {
        if (!hasScrolled && itemToScrollTo != null) {
            bringIntoViewRequesters.getValue(itemToScrollTo).bringIntoView()
            hasScrolled = true
        }
    }

    var useAutoSize by remember(engineSettings) { mutableStateOf(engineSettings.automaticFontSizeAdjustment) }
    var sliderValue by remember(initialFontSizeFactor) { mutableFloatStateOf(initialFontSizeFactor * PERCENT) }
    var forceZoom by remember(engineSettings) { mutableStateOf(engineSettings.forceUserScalableContent) }

    Column(modifier = modifier.verticalScroll(rememberScrollState())) {
        SwitchListItem(
            label = stringResource(R.string.preference_accessibility_auto_size),
            checked = useAutoSize,
            modifier =
                Modifier.bringIntoViewRequester(bringIntoViewRequesters.getValue(AccessibilitySettingsItem.AUTO_SIZE)),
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
            modifier =
                Modifier.bringIntoViewRequester(bringIntoViewRequesters.getValue(AccessibilitySettingsItem.FONT_SIZE)),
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
            modifier =
                Modifier.bringIntoViewRequester(bringIntoViewRequesters.getValue(AccessibilitySettingsItem.FORCE_ZOOM)),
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

private object NoOpAccessibilitySettingChanged : AccessibilitySettingChanged {
    override fun onAutoSizeChanged(enabled: Boolean) = Unit

    override fun onFontSizeFactorChanged(factor: Float) = Unit

    override fun onForceZoomChanged(enabled: Boolean) = Unit
}

private data class AccessibilitySettingsPreviewState(
    val automaticFontSizeAdjustment: Boolean,
    val fontSizeFactor: Float,
    val forceUserScalableContent: Boolean,
)

private class AccessibilitySettingsPreviewProvider :
    ThemedValueProvider<AccessibilitySettingsPreviewState>(
        baseValues =
            sequenceOf(
                AccessibilitySettingsPreviewState(
                    automaticFontSizeAdjustment = true,
                    fontSizeFactor = 1f,
                    forceUserScalableContent = false,
                ),
                AccessibilitySettingsPreviewState(
                    automaticFontSizeAdjustment = false,
                    fontSizeFactor = 1.5f,
                    forceUserScalableContent = true,
                ),
            ),
        displayNames = listOf("Automatic font sizing", "Manual font sizing"),
    )

@FlexibleWindowPreview
@Composable
private fun AccessibilitySettingsPreview(
    @PreviewParameter(AccessibilitySettingsPreviewProvider::class) state: ThemedValue<AccessibilitySettingsPreviewState>
) {
    AcornTheme(state.theme) {
        Surface {
            AccessibilitySettings(
                engineSettings =
                    DefaultSettings(
                        automaticFontSizeAdjustment = state.value.automaticFontSizeAdjustment,
                        forceUserScalableContent = state.value.forceUserScalableContent,
                    ),
                initialFontSizeFactor = state.value.fontSizeFactor,
                settingChanged = NoOpAccessibilitySettingChanged,
            )
        }
    }
}
