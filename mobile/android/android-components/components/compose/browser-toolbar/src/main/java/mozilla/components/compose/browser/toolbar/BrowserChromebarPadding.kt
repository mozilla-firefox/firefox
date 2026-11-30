/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar

import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.window.core.layout.WindowSizeClass
import mozilla.components.compose.base.theme.AcornTheme

/**
 * The horizontal padding a browser chrome bar applies at each end, so its content lines up across bars at the current
 * window size.
 */
@Composable
fun WindowSizeClass.browserChromebarHorizontalPadding(): Dp =
    if (isWidthAtLeastBreakpoint(WindowSizeClass.WIDTH_DP_MEDIUM_LOWER_BOUND)) {
        AcornTheme.layout.space.static300
    } else {
        0.dp
    }
