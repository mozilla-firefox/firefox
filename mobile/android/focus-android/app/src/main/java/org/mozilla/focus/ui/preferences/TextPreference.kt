/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.ui.preferences

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions
import org.mozilla.focus.ui.theme.focusTypography

internal val PreferenceMinHeight = 48.dp
internal const val DISABLED_PREFERENCE_ALPHA = 0.5f
private const val SUMMARY_MAX_LINES = 10

/**
 * Preference row showing a title and an optional summary, optionally clickable.
 *
 * @param title The title of the preference.
 * @param modifier Optional [Modifier] to be applied to the root of the row.
 * @param summary Optional text shown below the title. Nothing is shown when `null`.
 * @param enabled Whether the row can be interacted with. Disabled rows have dimmed text.
 * @param verticalPadding Vertical padding around the texts. Defaults to the padding of preferences with an icon frame;
 *   use [focusDimensions] `paddingDefault` for rows without one.
 * @param onClick Invoked when the row is clicked. The row is not clickable when `null`.
 */
@Composable
fun TextPreference(
    title: String,
    modifier: Modifier = Modifier,
    summary: String? = null,
    enabled: Boolean = true,
    verticalPadding: Dp = focusDimensions.paddingText,
    onClick: (() -> Unit)? = null,
) {
    val clickModifier =
        if (onClick != null) {
            Modifier.clickable(enabled = enabled, onClick = onClick)
        } else {
            Modifier
        }

    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .then(clickModifier)
                .heightIn(min = PreferenceMinHeight)
                .padding(horizontal = focusDimensions.paddingDefault),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PreferenceTexts(
            title = title,
            summary = summary,
            enabled = enabled,
            modifier = Modifier.weight(1f).padding(vertical = verticalPadding),
        )
    }
}

/**
 * Title and optional summary of a preference row.
 *
 * @param title The title of the preference.
 * @param summary Optional text shown below the title.
 * @param enabled Whether the texts are shown as enabled or dimmed.
 * @param modifier Optional [Modifier] to be applied to the [Column].
 */
@Composable
internal fun PreferenceTexts(
    title: String,
    summary: String?,
    enabled: Boolean,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.alpha(if (enabled) 1f else DISABLED_PREFERENCE_ALPHA)) {
        Text(
            text = title,
            style = focusTypography.preferenceTitle,
        )
        if (summary != null) {
            Text(
                text = summary,
                style = focusTypography.preferenceSummary,
                maxLines = SUMMARY_MAX_LINES,
            )
        }
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun TextPreferencePreviewLight() {
    FocusTheme {
        TextPreferenceSample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun TextPreferencePreviewDark() {
    FocusTheme {
        TextPreferenceSample()
    }
}

@Composable
private fun TextPreferenceSample() {
    Column(Modifier.background(colorResource(R.color.settings_background))) {
        TextPreference(title = "Language", summary = "System default", onClick = {})
        TextPreference(title = "Search engine", verticalPadding = focusDimensions.paddingDefault, onClick = {})
        TextPreference(title = "Disabled preference", summary = "Not available right now", enabled = false)
    }
}
