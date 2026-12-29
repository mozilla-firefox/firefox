/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.fragment

import android.content.res.Configuration
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

private const val ILLUSTRATION_WIDTH_FRACTION = 0.6f
private const val BOTTOM_GROUP_WIDTH_FRACTION = 0.8f
private val HeadlineTopPadding = 12.dp
private val TextWidth = 300.dp
private val CheckboxRowHeight = 32.dp

// Line heights approximate the font's natural line height plus the legacy lineSpacingExtra (8sp and 7sp).
private val HeadlineFontSize = 20.sp
private val HeadlineLineHeight = 31.5.sp
private val BodyFontSize = 15.sp
private val DescriptionLineHeight = 24.5.sp

/** Test tags of the tab crash reporter screen. */
object CrashReporterTestTags {
    const val HEADLINE = "headline"
    const val DESCRIPTION = "description"
    const val SEND_CRASH_CHECKBOX = "sendCrashCheckbox"
    const val CLOSE_TAB_BUTTON = "closeTabButton"
}

/**
 * Screen shown in place of a crashed tab, allowing to close it and to choose whether to send a crash report.
 *
 * @param onCloseTabClick Invoked when the close tab button is clicked, with whether a crash report should be sent.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun CrashReporterContent(
    onCloseTabClick: (sendCrashReport: Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    var sendCrashReport by rememberSaveable { mutableStateOf(true) }

    BoxWithConstraints(
        modifier =
            modifier.fillMaxSize().background(colorResource(R.color.splash_screen_background)).semantics {
                testTagsAsResourceId = true
            }
    ) {
        // The minimum height keeps the bottom group at the bottom of tall screens, while short screens scroll.
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).heightIn(min = maxHeight),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            CrashMessage()
            Spacer(modifier = Modifier.weight(1f))
            SendCrashReportCheckbox(
                checked = sendCrashReport,
                onCheckedChange = { sendCrashReport = it },
                modifier = Modifier.fillMaxWidth(BOTTOM_GROUP_WIDTH_FRACTION),
            )
            CloseTabButton(
                onClick = { onCloseTabClick(sendCrashReport) },
                modifier =
                    Modifier.padding(vertical = focusDimensions.paddingLarge).fillMaxWidth(BOTTOM_GROUP_WIDTH_FRACTION),
            )
        }
    }
}

@Composable
private fun CrashMessage(modifier: Modifier = Modifier) {
    val primaryTextColor = colorResource(R.color.primaryText)
    Column(modifier = modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Image(
            painter = painterResource(R.drawable.ic_error_session_crashed),
            contentDescription = null,
            modifier =
                Modifier.padding(top = focusDimensions.paddingSmall)
                    .fillMaxWidth(ILLUSTRATION_WIDTH_FRACTION)
                    .aspectRatio(1f),
            contentScale = ContentScale.FillBounds,
        )
        Text(
            text = stringResource(R.string.tab_crash_report_headline),
            modifier =
                Modifier.padding(top = HeadlineTopPadding).width(TextWidth).testTag(CrashReporterTestTags.HEADLINE),
            color = primaryTextColor,
            fontSize = HeadlineFontSize,
            lineHeight = HeadlineLineHeight,
            textAlign = TextAlign.Center,
            style =
                LocalTextStyle.current.copy(
                    lineHeightStyle =
                        LineHeightStyle(
                            alignment = LineHeightStyle.Alignment.Proportional,
                            trim = LineHeightStyle.Trim.LastLineBottom,
                        )
                ),
        )
        Text(
            text = stringResource(R.string.tab_crash_report_description),
            modifier =
                Modifier.padding(top = focusDimensions.paddingTiny)
                    .width(TextWidth)
                    .testTag(CrashReporterTestTags.DESCRIPTION),
            color = primaryTextColor,
            fontSize = BodyFontSize,
            lineHeight = DescriptionLineHeight,
            textAlign = TextAlign.Start,
        )
    }
}

@Composable
private fun SendCrashReportCheckbox(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier =
            modifier
                .height(CheckboxRowHeight)
                .toggleable(value = checked, role = Role.Checkbox, onValueChange = onCheckedChange)
                .testTag(CrashReporterTestTags.SEND_CRASH_CHECKBOX),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(
            checked = checked,
            onCheckedChange = null,
            modifier = Modifier.padding(start = focusDimensions.paddingTiny),
            colors =
                CheckboxDefaults.colors(
                    checkedColor = colorResource(R.color.accentBright),
                    uncheckedColor = colorResource(R.color.secondaryText),
                    checkmarkColor = colorResource(R.color.colorSecondary),
                ),
        )
        Text(
            text = stringResource(R.string.crash_report_send_crash_label),
            modifier = Modifier.padding(start = focusDimensions.paddingTiny),
            color = colorResource(R.color.primaryText),
            fontSize = BodyFontSize,
            style = MaterialTheme.typography.bodyMedium,
        )
    }
}

@Composable
private fun CloseTabButton(onClick: () -> Unit, modifier: Modifier = Modifier) {
    OutlinedButton(
        onClick = onClick,
        modifier = modifier.testTag(CrashReporterTestTags.CLOSE_TAB_BUTTON),
        colors =
            ButtonDefaults.outlinedButtonColors(
                containerColor = colorResource(R.color.menuBackground),
                contentColor = colorResource(R.color.contrastColor),
            ),
    ) {
        Text(
            text = stringResource(R.string.tab_crash_report_close_tab_button_label),
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun CrashReporterContentPreviewLight() {
    FocusTheme { CrashReporterContent(onCloseTabClick = {}) }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun CrashReporterContentPreviewDark() {
    FocusTheme { CrashReporterContent(onCloseTabClick = {}) }
}

@Preview(name = "short screen", showBackground = true, heightDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun CrashReporterContentPreviewShort() {
    FocusTheme { CrashReporterContent(onCloseTabClick = {}) }
}
