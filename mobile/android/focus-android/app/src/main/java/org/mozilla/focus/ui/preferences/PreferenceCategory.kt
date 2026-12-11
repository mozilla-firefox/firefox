/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.ui.preferences

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions
import org.mozilla.focus.ui.theme.focusTypography

/**
 * Header row shown above a group of related preferences.
 *
 * @param title The text of the category header.
 * @param modifier Optional [Modifier] to be applied to the root of the row.
 */
@Composable
fun PreferenceCategory(
    title: String,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = PreferenceMinHeight)
                .padding(horizontal = focusDimensions.paddingDefault)
                .semantics { heading() },
        contentAlignment = Alignment.CenterStart,
    ) {
        Text(
            text = title,
            style = focusTypography.preferenceTitle,
            modifier = Modifier.padding(vertical = focusDimensions.paddingDefault),
        )
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun PreferenceCategoryPreviewLight() {
    FocusTheme {
        PreferenceCategorySample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun PreferenceCategoryPreviewDark() {
    FocusTheme {
        PreferenceCategorySample()
    }
}

@Composable
private fun PreferenceCategorySample() {
    Box(Modifier.background(colorResource(R.color.settings_background))) {
        PreferenceCategory(title = "Theme")
    }
}
