/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.fragment

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldDecorator
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLengthReject
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import mozilla.components.ui.colors.PhotonColors
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusColors
import org.mozilla.focus.ui.theme.focusDimensions
import org.mozilla.focus.ui.theme.focusTypography
import org.mozilla.focus.ui.theme.metropolis

private val TitleTopPadding = 21.dp
private val IconSize = 24.dp
private val IconToFieldSpacing = 19.dp
private val FieldMinHeight = 48.dp
private val FieldHorizontalPadding = 4.dp
private val FieldUnderlineBottomInset = 8.dp
private val FieldUnderlineWidth = 1.dp
private val FieldFocusedUnderlineWidth = 2.dp

// The icon is 31dp below the title, and the field, centred on the icon, overflows it by half their height difference.
private val FieldRowTopPadding = 31.dp - (FieldMinHeight - IconSize) / 2
private val ButtonsTopPadding = 30.dp
private val ButtonMinWidth = 64.dp
private val ButtonMinHeight = 48.dp
private val ButtonHorizontalPadding = 12.dp
private val WarningMinHeight = 80.dp
private val WarningCornerRadius = 4.dp
private val WarningIconTopPadding = 26.dp
private val ViewTextPlatformStyle = PlatformTextStyle(includeFontPadding = true)

/** Test tags of the add to home screen dialog, matching the ids of the views they replace. */
object AddToHomescreenDialogTestTags {
    const val TITLE_FIELD = "edit_title"
    const val ADD = "addtohomescreen_dialog_add"
    const val CANCEL = "addtohomescreen_dialog_cancel"
    const val WARNING = "homescreen_dialog_warning_layout"
}

/**
 * Content of the dialog for adding a shortcut of the current page to the home screen.
 *
 * @param titleState The state of the editable shortcut title.
 * @param titleMaxLength The maximum length of the title. Edits that would make it longer are ignored.
 * @param showTrackingProtectionWarning Whether to show the warning that the shortcut opens with tracking protection
 *   turned off.
 * @param onAddClick Invoked when the add button is clicked.
 * @param onCancelClick Invoked when the cancel button is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the content.
 * @param icon The favicon of the page, shown next to the title field.
 */
@Composable
fun AddToHomescreenDialogContent(
    titleState: TextFieldState,
    titleMaxLength: Int,
    showTrackingProtectionWarning: Boolean,
    onAddClick: () -> Unit,
    onCancelClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: @Composable () -> Unit,
) {
    Column(modifier = modifier.fillMaxWidth().semantics { testTagsAsResourceId = true }) {
        Text(
            text = stringResource(R.string.menu_add_to_home_screen),
            color = colorResource(R.color.primaryText),
            style = focusTypography.dialogTitle.copy(letterSpacing = 0.05.em, platformStyle = ViewTextPlatformStyle),
            modifier =
                Modifier.fillMaxWidth()
                    .padding(
                        start = focusDimensions.paddingLarge,
                        top = TitleTopPadding,
                        end = focusDimensions.paddingLarge,
                    ),
        )
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier =
                Modifier.padding(
                    start = focusDimensions.paddingLarge,
                    top = FieldRowTopPadding,
                    end = focusDimensions.paddingLarge,
                ),
        ) {
            Box(modifier = Modifier.size(IconSize)) { icon() }
            Spacer(modifier = Modifier.width(IconToFieldSpacing))
            TitleField(
                state = titleState,
                maxLength = titleMaxLength,
                modifier = Modifier.weight(1f).testTag(AddToHomescreenDialogTestTags.TITLE_FIELD),
            )
        }
        Row(
            horizontalArrangement = Arrangement.spacedBy(focusDimensions.paddingText, Alignment.End),
            modifier = Modifier.fillMaxWidth().padding(top = ButtonsTopPadding, end = focusDimensions.paddingText),
        ) {
            DialogButton(
                text = stringResource(R.string.dialog_addtohomescreen_action_cancel),
                onClick = onCancelClick,
                modifier = Modifier.testTag(AddToHomescreenDialogTestTags.CANCEL),
            )
            DialogButton(
                text = stringResource(R.string.dialog_addtohomescreen_action_add),
                onClick = onAddClick,
                modifier = Modifier.testTag(AddToHomescreenDialogTestTags.ADD),
            )
        }
        if (showTrackingProtectionWarning) {
            TrackingProtectionWarning(
                modifier =
                    Modifier.padding(top = focusDimensions.paddingDefault)
                        .testTag(AddToHomescreenDialogTestTags.WARNING)
            )
        }
    }
}

@Composable
private fun TitleField(
    state: TextFieldState,
    maxLength: Int,
    modifier: Modifier = Modifier,
) {
    val textColor = colorResource(R.color.primaryText)
    val interactionSource = remember { MutableInteractionSource() }
    val isFocused by interactionSource.collectIsFocusedAsState()
    val underlineColor = if (isFocused) focusColors.dialogActiveControls else textColor
    val underlineWidth = if (isFocused) FieldFocusedUnderlineWidth else FieldUnderlineWidth
    val focusRequester = remember { FocusRequester() }
    val keyboardController = LocalSoftwareKeyboardController.current

    LaunchedEffect(Unit) {
        focusRequester.requestFocus()
        keyboardController?.show()
    }

    BasicTextField(
        state = state,
        modifier = modifier.focusRequester(focusRequester),
        inputTransformation = remember(maxLength) { InputTransformation.maxLengthReject(maxLength) },
        textStyle = TextStyle(color = textColor, fontSize = 20.sp),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text),
        lineLimits = TextFieldLineLimits.SingleLine,
        interactionSource = interactionSource,
        cursorBrush = SolidColor(textColor),
        decorator =
            TextFieldDecorator { innerTextField ->
                Box(
                    contentAlignment = Alignment.CenterStart,
                    modifier =
                        Modifier.heightIn(min = FieldMinHeight)
                            .drawBehind {
                                val inset = FieldHorizontalPadding.toPx()
                                val strokeWidth = underlineWidth.toPx()
                                val y = size.height - FieldUnderlineBottomInset.toPx() - strokeWidth / 2
                                drawLine(
                                    color = underlineColor,
                                    start = Offset(inset, y),
                                    end = Offset(size.width - inset, y),
                                    strokeWidth = strokeWidth,
                                )
                            }
                            .padding(horizontal = FieldHorizontalPadding),
                ) {
                    innerTextField()
                }
            },
    )
}

@Composable
private fun DialogButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    TextButton(
        onClick = onClick,
        modifier = modifier.widthIn(min = ButtonMinWidth).heightIn(min = ButtonMinHeight),
        contentPadding = PaddingValues(horizontal = ButtonHorizontalPadding),
    ) {
        Text(
            text = text,
            color = focusColors.dialogActiveControls,
            style = TextStyle(fontFamily = metropolis, fontWeight = FontWeight.SemiBold, fontSize = 14.sp),
        )
    }
}

@Composable
private fun TrackingProtectionWarning(modifier: Modifier = Modifier) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = WarningMinHeight)
                .background(
                    color = colorResource(R.color.images_removal_warning_background_color),
                    shape = RoundedCornerShape(bottomStart = WarningCornerRadius, bottomEnd = WarningCornerRadius),
                )
    ) {
        Icon(
            painter = painterResource(iconsR.drawable.mozac_ic_shield_slash_24),
            contentDescription = null,
            tint = PhotonColors.White,
            modifier =
                Modifier.padding(start = focusDimensions.paddingLarge, top = WarningIconTopPadding).size(IconSize),
        )
        Text(
            text = stringResource(R.string.dialog_addtohomescreen_tracking_protection2),
            color = PhotonColors.White,
            style =
                TextStyle(fontFamily = FontFamily.SansSerif, fontSize = 14.sp, platformStyle = ViewTextPlatformStyle),
            modifier =
                Modifier.weight(1f)
                    .padding(horizontal = focusDimensions.paddingDefault)
                    .align(Alignment.CenterVertically),
        )
    }
}

@Preview(name = "light theme", widthDp = 294, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "dark theme", widthDp = 294, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun AddToHomescreenDialogContentPreview() {
    AddToHomescreenDialogContentSample(title = "Mozilla", showTrackingProtectionWarning = false)
}

@Preview(name = "warning light theme", widthDp = 294, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "warning dark theme", widthDp = 294, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun AddToHomescreenDialogContentWarningPreview() {
    AddToHomescreenDialogContentSample(title = "Mozilla", showTrackingProtectionWarning = true)
}

@Preview(name = "long title light theme", widthDp = 294, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "long title dark theme", widthDp = 294, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun AddToHomescreenDialogContentLongTitlePreview() {
    AddToHomescreenDialogContentSample(
        title = "A very long page title that keeps going well past the width of the field to check how it is cut",
        showTrackingProtectionWarning = true,
    )
}

@Composable
private fun AddToHomescreenDialogContentSample(title: String, showTrackingProtectionWarning: Boolean) {
    FocusTheme {
        AddToHomescreenDialogContent(
            titleState = rememberTextFieldState(title),
            titleMaxLength = AddToHomescreenDialogFragment.MAX_TITLE_LENGTH,
            showTrackingProtectionWarning = showTrackingProtectionWarning,
            onAddClick = {},
            onCancelClick = {},
            modifier = Modifier.background(colorResource(R.color.modal_background)),
        ) {
            Icon(
                painter = painterResource(iconsR.drawable.mozac_ic_globe_24),
                contentDescription = null,
                tint = colorResource(R.color.primaryText),
            )
        }
    }
}
