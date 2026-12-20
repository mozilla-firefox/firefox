/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.microsurvey.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.annotation.FlexibleWindowLightDarkPreview
import mozilla.components.compose.base.button.IconButton
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * The header UI used for microsurvey.
 *
 * @param title The text that will be visible on the header.
 * @param onCloseButtonClick Invoked when the close button is clicked.
 */
@Composable
fun MicrosurveyHeader(
    title: String,
    onCloseButtonClick: () -> Unit,
) {
    Row(
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().padding(vertical = FirefoxTheme.layout.space.static100),
    ) {
        Row(
            modifier =
                Modifier.wrapContentWidth()
                    .weight(1f, fill = false)
                    .padding(start = FirefoxTheme.layout.space.static400, end = FirefoxTheme.layout.space.static200)
        ) {
            Image(
                painter = painterResource(R.drawable.ic_firefox),
                contentDescription = stringResource(id = R.string.microsurvey_app_icon_content_description),
                modifier = Modifier.size(24.dp),
            )

            Spacer(modifier = Modifier.width(FirefoxTheme.layout.space.static100))

            Text(
                text = title,
                style = FirefoxTheme.typography.headline6,
            )
        }

        IconButton(
            onClick = onCloseButtonClick,
            contentDescription = stringResource(id = R.string.microsurvey_close_button_content_description),
        ) {
            Icon(
                painter = painterResource(id = iconsR.drawable.mozac_ic_cross_20),
                contentDescription = null,
            )
        }
    }
}

@FlexibleWindowLightDarkPreview
@Preview(
    name = "Large Font",
    fontScale = 2.0f,
)
@Composable
private fun MicrosurveyHeaderPreview() {
    FirefoxTheme {
        Surface {
            MicrosurveyHeader(stringResource(R.string.micro_survey_survey_header_2)) {}
        }
    }
}
