/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.ui.preferences

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.sp
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

private val LearnMoreTextStyle = TextStyle(fontSize = 12.sp)

/**
 * Preference row showing a title, an optional summary, a "Learn more" link and a trailing switch. The whole row except
 * the link toggles the switch.
 *
 * @param title The title of the preference.
 * @param checked Whether the switch is on.
 * @param onCheckedChange Invoked with the requested new value when the row is clicked.
 * @param onLearnMoreClick Invoked when the "Learn more" link is clicked. The link stays clickable when the row is
 *   disabled.
 * @param modifier Optional [Modifier] to be applied to the root of the row.
 * @param summary Optional text shown below the title. Nothing is shown when `null`.
 * @param enabled Whether the row can be toggled. Disabled rows have dimmed title, summary and switch.
 * @param learnMoreModifier Optional [Modifier] to be applied to the "Learn more" link, for example a test tag.
 */
@Composable
fun SwitchLearnMorePreference(
    title: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    onLearnMoreClick: () -> Unit,
    modifier: Modifier = Modifier,
    summary: String? = null,
    enabled: Boolean = true,
    learnMoreModifier: Modifier = Modifier,
) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .toggleable(
                    value = checked,
                    enabled = enabled,
                    role = Role.Switch,
                    onValueChange = onCheckedChange,
                )
                .heightIn(min = PreferenceMinHeight)
                .padding(horizontal = focusDimensions.paddingDefault),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f).padding(vertical = focusDimensions.paddingDefault)) {
            PreferenceTexts(title = title, summary = summary, enabled = enabled)
            Text(
                text = stringResource(R.string.preference_mozilla_telemetry_summary),
                color = colorResource(R.color.preference_learn_more_link),
                style = LearnMoreTextStyle,
                modifier =
                    learnMoreModifier
                        .clickable(role = Role.Button, onClick = onLearnMoreClick)
                        .padding(vertical = focusDimensions.paddingTiny),
            )
        }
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

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun SwitchLearnMorePreferencePreviewLight() {
    FocusTheme {
        SwitchLearnMorePreferenceSample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun SwitchLearnMorePreferencePreviewDark() {
    FocusTheme {
        SwitchLearnMorePreferenceSample()
    }
}

@Composable
private fun SwitchLearnMorePreferenceSample() {
    Column(Modifier.background(colorResource(R.color.settings_background))) {
        SwitchLearnMorePreference(
            title = "For top sites",
            summary = "Enable to have Firefox Focus autocomplete over 450 popular URLs in the address bar.",
            checked = true,
            onCheckedChange = {},
            onLearnMoreClick = {},
        )
        SwitchLearnMorePreference(
            title = "Show search suggestions",
            checked = false,
            onCheckedChange = {},
            onLearnMoreClick = {},
        )
        SwitchLearnMorePreference(
            title = "Disabled preference",
            summary = "Not available right now",
            checked = true,
            onCheckedChange = {},
            onLearnMoreClick = {},
            enabled = false,
        )
    }
}
