/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.ui.preferences

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusColors
import org.mozilla.focus.ui.theme.focusDimensions

private val RadioButtonSize = 48.dp
private val RadioButtonStartMargin = 18.dp

/**
 * Preference row with a leading radio button. Group related rows in a container using [Modifier.selectableGroup] so
 * accessibility services treat them as a single choice.
 *
 * @param title The title of the option.
 * @param selected Whether this option is the selected one.
 * @param onClick Invoked when the row is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the row.
 * @param enabled Whether the row can be interacted with. Disabled rows have a dimmed title.
 */
@Composable
fun RadioButtonPreference(
    title: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = PreferenceMinHeight)
                .selectable(
                    selected = selected,
                    enabled = enabled,
                    role = Role.RadioButton,
                    onClick = onClick,
                ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RadioButton(
            selected = selected,
            onClick = null,
            enabled = enabled,
            colors = RadioButtonDefaults.colors(selectedColor = focusColors.radioButtonSelected),
            modifier = Modifier.padding(start = RadioButtonStartMargin).size(RadioButtonSize),
        )
        Text(
            text = title,
            style = MaterialTheme.typography.bodyLarge,
            color = focusColors.settingsTextColor,
            modifier =
                Modifier.weight(1f)
                    .padding(horizontal = focusDimensions.paddingDefault)
                    .alpha(if (enabled) 1f else DISABLED_PREFERENCE_ALPHA),
        )
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun RadioButtonPreferencePreviewLight() {
    FocusTheme {
        RadioButtonPreferenceSample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun RadioButtonPreferencePreviewDark() {
    FocusTheme {
        RadioButtonPreferenceSample()
    }
}

@Composable
private fun RadioButtonPreferenceSample() {
    Column(Modifier.background(colorResource(R.color.settings_background)).selectableGroup()) {
        RadioButtonPreference(title = "Light", selected = false, onClick = {})
        RadioButtonPreference(title = "Dark", selected = true, onClick = {})
        RadioButtonPreference(title = "Follow device theme", selected = false, onClick = {}, enabled = false)
    }
}
