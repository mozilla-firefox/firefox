/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings

import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.base.theme.PreviewThemeProvider
import mozilla.components.compose.base.theme.Theme
import mozilla.components.compose.settings.accessibility.AccessibilitySettingChanged
import mozilla.components.compose.settings.accessibility.AccessibilitySettings
import mozilla.components.compose.settings.accessibility.AccessibilitySettingsItem
import mozilla.components.concept.engine.DefaultSettings
import mozilla.components.concept.engine.Settings
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * The Accessibility settings screen, with a top app bar above [AccessibilitySettings].
 *
 * @param engineSettings The engine [Settings] that are read and updated by this screen.
 * @param initialFontSizeFactor The saved font size factor, where 1 is 100%.
 * @param settingChanged [AccessibilitySettingChanged] that is called after a setting changed.
 * @param onNavigationIconClick Invoked when the user taps the navigation icon.
 * @param itemToScrollTo Optional [AccessibilitySettingsItem] to scroll into view when the screen is first shown.
 */
@Composable
fun AccessibilitySettingsScreen(
    engineSettings: Settings,
    initialFontSizeFactor: Float,
    settingChanged: AccessibilitySettingChanged,
    onNavigationIconClick: () -> Unit,
    itemToScrollTo: AccessibilitySettingsItem? = null,
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = stringResource(R.string.preferences_accessibility),
                        style = FirefoxTheme.typography.headline5,
                    )
                },
                navigationIcon = {
                    IconButton(
                        onClick = onNavigationIconClick,
                        contentDescription = stringResource(R.string.action_bar_up_description),
                    ) {
                        Icon(painter = painterResource(iconsR.drawable.mozac_ic_back_24), contentDescription = null)
                    }
                },
                windowInsets = WindowInsets(top = 0.dp, bottom = 0.dp),
            )
        }
    ) { paddingValues ->
        AccessibilitySettings(
            engineSettings = engineSettings,
            initialFontSizeFactor = initialFontSizeFactor,
            settingChanged = settingChanged,
            modifier = Modifier.padding(paddingValues).fillMaxSize(),
            itemToScrollTo = itemToScrollTo,
        )
    }
}

private object NoOpAccessibilitySettingChanged : AccessibilitySettingChanged {
    override fun onAutoSizeChanged(enabled: Boolean) = Unit

    override fun onFontSizeFactorChanged(factor: Float) = Unit

    override fun onForceZoomChanged(enabled: Boolean) = Unit
}

@FlexibleWindowPreview
@Composable
private fun AccessibilitySettingsScreenPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    FirefoxTheme(theme) {
        AccessibilitySettingsScreen(
            engineSettings = DefaultSettings(automaticFontSizeAdjustment = false),
            initialFontSizeFactor = 1f,
            settingChanged = NoOpAccessibilitySettingChanged,
            onNavigationIconClick = {},
        )
    }
}
