/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.cfr

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.cfr.CfrPopup.IndicatorDirection.DOWN
import mozilla.components.compose.cfr.CfrPopup.IndicatorDirection.UP
import mozilla.components.ui.icons.R as iconsR

private const val DISMISS_ICON_UP_INDICATOR_OFFSET = 9

/**
 * Complete content of the popup. [CfrPopupShape] with a gradient background containing [text] and a dismiss ("X")
 * button.
 *
 * @param popupBodyColors The [CfrPopupBackground] painted in the popup.
 * @param showDismissButton Whether to show the dismiss button in the popup.
 * @param dismissButtonColor The tint color that should be applied to the dismiss button.
 * @param indicatorDirection The direction the indicator arrow is pointing to.
 * @param indicatorArrowStartOffset Maximum distance between the popup start and the indicator arrow. If there isn't
 *   enough space this could automatically be overridden up to 0.
 * @param onDismiss Callback for when the popup is dismissed indicating also if the dismissal was explicit - by tapping
 *   the "X" button or not.
 * @param popupWidth Width of the popup. Defaults to [CfrPopup.DEFAULT_WIDTH]. To be used as maximum width when
 *   alignment is set to [PopupAlignment.BODY_CENTERED_IN_SCREEN].
 * @param title Optional [Text] composable to show just above the popup text.
 * @param text [Text] already styled and ready to be shown in the popup.
 * @param action Optional other composable to show just below the popup text.
 */
@Composable
@Suppress("LongMethod", "CognitiveComplexMethod")
fun CFRPopupContent(
    popupBodyColors: CfrPopupBackground,
    showDismissButton: Boolean,
    dismissButtonColor: Int,
    indicatorDirection: CfrPopup.IndicatorDirection,
    indicatorArrowStartOffset: Dp,
    onDismiss: (Boolean) -> Unit,
    popupWidth: Dp = CfrPopup.DEFAULT_WIDTH.dp,
    title: @Composable (() -> Unit)? = null,
    text: @Composable (() -> Unit),
    action: @Composable (() -> Unit) = {},
) {
    val popupShape =
        CfrPopupShape(
            indicatorDirection,
            indicatorArrowStartOffset,
            CfrPopup.DEFAULT_INDICATOR_HEIGHT.dp,
            CfrPopup.DEFAULT_CORNER_RADIUS.dp,
        )

    val brush =
        when (popupBodyColors) {
            is CfrPopupBackground.Gradient -> popupBodyColors.brush
            is CfrPopupBackground.Colors ->
                Brush.linearGradient(
                    colors = popupBodyColors.colors.map { Color(it) },
                    end = Offset(0f, Float.POSITIVE_INFINITY),
                    start = Offset(Float.POSITIVE_INFINITY, 0f),
                )
        }

    Box(modifier = Modifier.width(popupWidth + CfrPopup.DEFAULT_EXTRA_HORIZONTAL_PADDING.dp)) {
        Surface(
            color = Color.Transparent,
            // Need to override the default RectangleShape to avoid casting shadows for that shape.
            shape = popupShape,
            modifier =
                Modifier.align(Alignment.CenterStart)
                    .background(
                        shape = popupShape,
                        brush = brush,
                    )
                    .wrapContentHeight()
                    .width(popupWidth),
        ) {
            val topIndicatorHeight =
                if (indicatorDirection == UP) {
                    CfrPopup.DEFAULT_INDICATOR_HEIGHT.dp
                } else {
                    0.dp
                }
            val bottomIndicatorHeight =
                if (indicatorDirection == DOWN) {
                    CfrPopup.DEFAULT_INDICATOR_HEIGHT.dp
                } else {
                    0.dp
                }

            Column(
                modifier =
                    Modifier.padding(
                        start = AcornTheme.layout.space.static200,
                        top = AcornTheme.layout.space.static200 + topIndicatorHeight,
                        end = AcornTheme.layout.space.static200,
                        bottom = AcornTheme.layout.space.static200 + bottomIndicatorHeight,
                    )
            ) {
                Box(
                    modifier =
                        Modifier.padding(
                            end =
                                if (showDismissButton) {
                                    AcornTheme.layout.space.static300 // 8dp extra padding to the "X" icon
                                } else {
                                    AcornTheme.layout.space.static200
                                }
                        )
                ) {
                    Column {
                        title?.let {
                            title()

                            Spacer(modifier = Modifier.height(AcornTheme.layout.space.static100))
                        }

                        text()
                    }
                }

                action()
            }
        }

        if (showDismissButton) {
            IconButton(
                onClick = { onDismiss(true) },
                contentDescription = stringResource(R.string.mozac_cfr_dismiss_button_content_description),
                modifier =
                    Modifier.align(Alignment.TopEnd)
                        .padding(end = 6.dp)
                        .size(AcornTheme.layout.size.static600)
                        .semantics {
                            testTagsAsResourceId = true
                            testTag = "cfr.dismiss"
                        },
            ) {
                val dismissIconTopOffset = if (indicatorDirection == UP) DISMISS_ICON_UP_INDICATOR_OFFSET.dp else 0.dp

                Icon(
                    painter = painterResource(iconsR.drawable.mozac_ic_cross_20),
                    contentDescription = null,
                    modifier =
                        Modifier
                            // Following alignment and padding are intended to visually align the middle
                            // of the "X" button with the top of the text.
                            .align(Alignment.Center)
                            .padding(top = dismissIconTopOffset),
                    tint = Color(dismissButtonColor),
                )
            }
        }
    }
}

@Composable
@Preview(locale = "en", name = "LTR")
@Preview(locale = "ar", name = "RTL")
@Preview(uiMode = Configuration.UI_MODE_NIGHT_YES, name = "Dark theme")
@Preview(uiMode = Configuration.UI_MODE_NIGHT_NO, name = "Light theme")
private fun CFRPopupAbovePreview() {
    CFRPopupContent(
        popupBodyColors = CfrPopupBackground.Colors(listOf(Color.Cyan.toArgb(), Color.Blue.toArgb())),
        showDismissButton = true,
        dismissButtonColor = Color.Black.toArgb(),
        indicatorDirection = DOWN,
        indicatorArrowStartOffset = CfrPopup.DEFAULT_INDICATOR_START_OFFSET.dp,
        onDismiss = {},
        text = { Text("Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod") },
    )
}

@Composable
@Preview(locale = "en", name = "LTR")
@Preview(locale = "ar", name = "RTL")
@Preview(uiMode = Configuration.UI_MODE_NIGHT_YES, name = "Dark theme")
@Preview(uiMode = Configuration.UI_MODE_NIGHT_NO, name = "Light theme")
private fun CFRPopupBelowPreview() {
    CFRPopupContent(
        popupBodyColors = CfrPopupBackground.Colors(listOf(Color.Cyan.toArgb(), Color.Blue.toArgb())),
        showDismissButton = true,
        dismissButtonColor = Color.Black.toArgb(),
        indicatorDirection = UP,
        indicatorArrowStartOffset = CfrPopup.DEFAULT_INDICATOR_START_OFFSET.dp,
        onDismiss = {},
        text = { Text("Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod") },
    )
}

@Composable
@Preview(locale = "en", name = "LTR")
@Preview(locale = "ar", name = "RTL")
@Preview(uiMode = Configuration.UI_MODE_NIGHT_YES, name = "Dark theme")
@Preview(uiMode = Configuration.UI_MODE_NIGHT_NO, name = "Light theme")
private fun CFRPopupBelowPreviewWithTitle() {
    CFRPopupContent(
        popupBodyColors = CfrPopupBackground.Colors(listOf(Color.Cyan.toArgb(), Color.Blue.toArgb())),
        showDismissButton = true,
        dismissButtonColor = Color.Black.toArgb(),
        indicatorDirection = UP,
        indicatorArrowStartOffset = CfrPopup.DEFAULT_INDICATOR_START_OFFSET.dp,
        onDismiss = {},
        title = {
            Text(
                text = "This is the title",
                fontWeight = FontWeight.SemiBold,
            )
        },
        text = {
            Text("Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod")
        },
    )
}

@Composable
@Preview(locale = "en", name = "LTR")
@Preview(locale = "ar", name = "RTL")
@Preview(uiMode = Configuration.UI_MODE_NIGHT_YES, name = "Dark theme")
@Preview(uiMode = Configuration.UI_MODE_NIGHT_NO, name = "Light theme")
private fun CFRPopupGradient() {
    CFRPopupContent(
        popupBodyColors = CfrPopupBackground.Gradient(brush = AcornTheme.gradients.cfr.brush),
        showDismissButton = true,
        dismissButtonColor = Color.White.toArgb(),
        indicatorDirection = UP,
        indicatorArrowStartOffset = CfrPopup.DEFAULT_INDICATOR_START_OFFSET.dp,
        onDismiss = {},
        title = {
            Text(
                text = "This is the title",
                color = Color.White,
                fontWeight = FontWeight.SemiBold,
            )
        },
        text = {
            Text(
                text = "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod",
                color = Color.White,
            )
        },
    )
}
