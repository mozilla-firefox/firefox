/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.ui.preferences

import android.content.res.Configuration
import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

private val TrailingIconSize = 24.dp

/**
 * Clickable preference row showing a title, an optional summary and an optional decorative icon after the texts.
 *
 * @param title The title of the preference.
 * @param onClick Invoked when the row is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the row.
 * @param summary Optional text shown below the title. Nothing is shown when `null`.
 * @param iconRes Optional drawable shown at the end of the row with its own colors. Nothing is shown when `null`.
 * @param enabled Whether the row can be interacted with. Disabled rows have dimmed content.
 */
@Composable
fun TrailingIconPreference(
    title: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    summary: String? = null,
    @DrawableRes iconRes: Int? = null,
    enabled: Boolean = true,
) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .clickable(enabled = enabled, onClick = onClick)
                .heightIn(min = PreferenceMinHeight)
                .padding(horizontal = focusDimensions.paddingDefault),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PreferenceTexts(
            title = title,
            summary = summary,
            enabled = enabled,
            modifier = Modifier.weight(1f).padding(vertical = focusDimensions.paddingDefault),
        )
        if (iconRes != null) {
            Image(
                painter = painterResource(iconRes),
                contentDescription = null,
                modifier =
                    Modifier.padding(end = focusDimensions.paddingDefault)
                        .size(TrailingIconSize)
                        .alpha(if (enabled) 1f else DISABLED_PREFERENCE_ALPHA),
            )
        }
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun TrailingIconPreferencePreviewLight() {
    FocusTheme {
        TrailingIconPreferenceSample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun TrailingIconPreferencePreviewDark() {
    FocusTheme {
        TrailingIconPreferenceSample()
    }
}

@Composable
private fun TrailingIconPreferenceSample() {
    Column(Modifier.background(colorResource(R.color.settings_background))) {
        TrailingIconPreference(
            title = "Camera",
            summary = "Ask to allow",
            iconRes = iconsR.drawable.mozac_ic_camera_24,
            onClick = {},
        )
        TrailingIconPreference(
            title = "Help",
            iconRes = iconsR.drawable.mozac_ic_link_24,
            onClick = {},
        )
        TrailingIconPreference(title = "About Firefox Focus", onClick = {})
        TrailingIconPreference(
            title = "Disabled preference",
            summary = "Not available right now",
            iconRes = iconsR.drawable.mozac_ic_location_24,
            enabled = false,
            onClick = {},
        )
    }
}
