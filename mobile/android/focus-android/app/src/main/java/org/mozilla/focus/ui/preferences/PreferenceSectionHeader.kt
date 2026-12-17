/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.ui.preferences

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions
import org.mozilla.focus.ui.theme.metropolis

private val SectionHeaderTopPadding = 20.dp

/**
 * Bold header shown above a section of preferences.
 *
 * @param title The text of the section header.
 * @param modifier Optional [Modifier] to be applied to the header.
 */
@Composable
fun PreferenceSectionHeader(
    title: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = title,
        color = colorResource(R.color.primaryText),
        style =
            TextStyle(
                fontFamily = metropolis,
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp,
                letterSpacing = 0.56.sp, // from 14sp textSize * 0.04 letterSpacing
            ),
        textAlign = TextAlign.Start,
        modifier =
            modifier
                .fillMaxWidth()
                .padding(start = focusDimensions.paddingDefault, top = SectionHeaderTopPadding)
                .semantics { heading() },
    )
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun PreferenceSectionHeaderPreviewLight() {
    FocusTheme {
        PreferenceSectionHeaderSample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun PreferenceSectionHeaderPreviewDark() {
    FocusTheme {
        PreferenceSectionHeaderSample()
    }
}

@Composable
private fun PreferenceSectionHeaderSample() {
    Column(Modifier.background(colorResource(R.color.settings_background))) {
        PreferenceSectionHeader(title = "Developer tools")
        TextPreference(title = "Remote debugging via USB/Wi-Fi", verticalPadding = focusDimensions.paddingDefault)
    }
}
