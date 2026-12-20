/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.button

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.RadioButton as M3RadioButton
import androidx.compose.material3.RadioButtonColors
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.base.theme.PreviewThemeProvider
import mozilla.components.compose.base.theme.Theme

/**
 * Radio Button.
 *
 * @param selected [Boolean] indicating whether the radio button is selected or not.
 * @param modifier [Modifier] to be applied to the radio button.
 * @param enabled [Boolean] that controls if radio button is selectable.
 * @param colors [RadioButtonColors] that will be used to resolve the color used for this radio button in different
 *   states.
 * @param onClick Invoked when the radio button is clicked.
 */
@Composable
fun RadioButton(
    selected: Boolean,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    colors: RadioButtonColors = RadioButtonDefaults.colors(),
    onClick: () -> Unit,
) {
    M3RadioButton(
        selected = selected,
        modifier = modifier,
        enabled = enabled,
        colors = colors,
        onClick = onClick,
    )
}

@Composable
@Preview
private fun RadioButtonPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    val radioOptions = listOf("One", "Two", "Three")
    val (selectedOption, onOptionSelected) = remember { mutableStateOf(radioOptions[1]) }

    AcornTheme(theme) {
        Surface {
            Column {
                radioOptions.forEach { text ->
                    val selected = text == selectedOption

                    Row(
                        modifier =
                            Modifier.fillMaxWidth()
                                .padding(horizontal = AcornTheme.layout.space.static200)
                                .selectable(
                                    selected = selected,
                                    onClick = { onOptionSelected(text) },
                                ),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(
                            selected = selected,
                            onClick = { onOptionSelected(text) },
                        )

                        Spacer(modifier = Modifier.padding(AcornTheme.layout.space.static200))

                        Text(text = text)
                    }
                }

                Row(
                    modifier =
                        Modifier.fillMaxWidth()
                            .selectable(
                                selected = false,
                                onClick = {},
                            )
                            .padding(horizontal = AcornTheme.layout.space.static200),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    RadioButton(
                        selected = false,
                        enabled = false,
                        onClick = {},
                    )

                    Spacer(modifier = Modifier.padding(AcornTheme.layout.space.static200))

                    Text(text = "Disabled")
                }
            }
        }
    }
}
