/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.ui.preferences

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchColors
import androidx.compose.material3.SwitchDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

internal val WidgetFrameMinWidth = 58.dp
private const val CHECKED_TRACK_ALPHA = 0.4f
private const val UNCHECKED_TRACK_ALPHA = 0.3f

/**
 * Preference row showing a title, an optional summary and a trailing switch. The whole row toggles the switch.
 *
 * The switch only reflects [checked]; callers that must not change the value immediately (for example when the change
 * depends on an external confirmation) can keep [checked] unchanged in [onCheckedChange].
 *
 * @param title The title of the preference.
 * @param checked Whether the switch is on.
 * @param onCheckedChange Invoked with the requested new value when the row is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the row.
 * @param summary Optional text shown below the title. Nothing is shown when `null`.
 * @param enabled Whether the row can be interacted with. Disabled rows have dimmed content.
 */
@Composable
fun SwitchPreference(
    title: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    summary: String? = null,
    enabled: Boolean = true,
) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = PreferenceMinHeight)
                .toggleable(
                    value = checked,
                    enabled = enabled,
                    role = Role.Switch,
                    onValueChange = onCheckedChange,
                )
                .padding(horizontal = focusDimensions.paddingDefault),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PreferenceTexts(
            title = title,
            summary = summary,
            enabled = enabled,
            modifier = Modifier.weight(1f).padding(vertical = focusDimensions.paddingDefault),
        )
        Box(
            modifier = Modifier.widthIn(min = WidgetFrameMinWidth),
            contentAlignment = Alignment.CenterEnd,
        ) {
            Switch(
                checked = checked,
                onCheckedChange = null,
                enabled = enabled,
                colors = switchPreferenceColors(),
            )
        }
    }
}

@Composable
internal fun switchPreferenceColors(): SwitchColors {
    val checkedColor = colorResource(R.color.accentBright)
    val uncheckedColor = colorResource(R.color.secondaryText)
    val checkedTrackColor = checkedColor.copy(alpha = CHECKED_TRACK_ALPHA)
    val uncheckedTrackColor = uncheckedColor.copy(alpha = UNCHECKED_TRACK_ALPHA)

    return SwitchDefaults.colors(
        checkedThumbColor = checkedColor,
        checkedTrackColor = checkedTrackColor,
        checkedBorderColor = Color.Transparent,
        uncheckedThumbColor = uncheckedColor,
        uncheckedTrackColor = uncheckedTrackColor,
        uncheckedBorderColor = Color.Transparent,
        disabledCheckedThumbColor = checkedColor.disabled(),
        disabledCheckedTrackColor = checkedTrackColor.disabled(),
        disabledCheckedBorderColor = Color.Transparent,
        disabledUncheckedThumbColor = uncheckedColor.disabled(),
        disabledUncheckedTrackColor = uncheckedTrackColor.disabled(),
        disabledUncheckedBorderColor = Color.Transparent,
    )
}

private fun Color.disabled() = copy(alpha = alpha * DISABLED_PREFERENCE_ALPHA)

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun SwitchPreferencePreviewLight() {
    FocusTheme {
        SwitchPreferenceSample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun SwitchPreferencePreviewDark() {
    FocusTheme {
        SwitchPreferenceSample()
    }
}

@Composable
private fun SwitchPreferenceSample() {
    Column(Modifier.background(colorResource(R.color.settings_background))) {
        SwitchPreference(title = "Make Firefox Focus your default browser", checked = false, onCheckedChange = {})
        SwitchPreference(
            title = "Block JavaScript",
            summary = "Some pages may not work properly",
            checked = true,
            onCheckedChange = {},
        )
        SwitchPreference(title = "Disabled preference", checked = true, onCheckedChange = {}, enabled = false)
    }
}
