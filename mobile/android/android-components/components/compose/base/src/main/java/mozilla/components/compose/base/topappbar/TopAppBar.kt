/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.topappbar

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar as M3TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import mozilla.components.compose.base.R
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.ui.icons.R as iconsR

/**
 * Top app bar that displays information and actions at the top of a screen.
 *
 * @param title The title of the screen.
 * @param onNavigateUp Invoked when the up navigation button is clicked.
 * @param modifier [Modifier] to be applied to the top app bar.
 * @param selectionTitle The title shown in multi-select mode.
 * @param isInSelectionMode Whether the screen is in multi-select mode.
 * @param windowInsets The window insets applied to the content of the top app bar. Defaults to none, for screens whose
 *   host already pads the window by the system bars. Pass [TopAppBarDefaults.windowInsets] on edge-to-edge screens.
 * @param trailingActions The actions displayed at the end of the top app bar. Use [TopAppBarIconButton] so icons are
 *   tinted to match the top app bar.
 */
@Composable
fun TopAppBar(
    title: String,
    onNavigateUp: () -> Unit,
    modifier: Modifier = Modifier,
    selectionTitle: String = title,
    isInSelectionMode: Boolean = false,
    windowInsets: WindowInsets = WindowInsets(),
    trailingActions: @Composable RowScope.() -> Unit = {},
) {
    val containerColor = if (isInSelectionMode) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface
    val contentColor =
        if (isInSelectionMode) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface

    M3TopAppBar(
        title = {
            Text(
                text = if (isInSelectionMode) selectionTitle else title,
                modifier = Modifier.semantics { heading() },
                overflow = TextOverflow.Ellipsis,
                maxLines = 1,
                style = AcornTheme.typography.headline5,
            )
        },
        modifier = modifier,
        navigationIcon = {
            TopAppBarIconButton(
                iconRes = iconsR.drawable.mozac_ic_back_24,
                contentDescription =
                    stringResource(R.string.mozac_compose_base_top_app_bar_navigate_up_content_description),
                onClick = onNavigateUp,
            )
        },
        actions = trailingActions,
        windowInsets = windowInsets,
        colors =
            TopAppBarDefaults.topAppBarColors(
                containerColor = containerColor,
                navigationIconContentColor = contentColor,
                titleContentColor = contentColor,
                actionIconContentColor = contentColor,
            ),
    )
}

/**
 * Icon button for the actions of a [TopAppBar], tinted with the content color of the top app bar.
 *
 * @param iconRes The icon to show.
 * @param contentDescription Text used by accessibility services to describe what this button does.
 * @param onClick Invoked when the button is clicked.
 * @param modifier [Modifier] to be applied to the button.
 */
@Composable
fun TopAppBarIconButton(
    @DrawableRes iconRes: Int,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    IconButton(
        onClick = onClick,
        contentDescription = contentDescription,
        modifier = modifier,
        colors = IconButtonDefaults.iconButtonColors(contentColor = LocalContentColor.current),
    ) {
        Icon(
            painter = painterResource(iconRes),
            contentDescription = null,
        )
    }
}

private data class TopAppBarPreviewState(
    val title: String,
    val isInSelectionMode: Boolean = false,
)

private class TopAppBarPreviewParameterProvider :
    ThemedValueProvider<TopAppBarPreviewState>(
        baseValues =
            sequenceOf(
                TopAppBarPreviewState(title = "Title"),
                TopAppBarPreviewState(
                    title = "A title that is far too long to fit within the width of the top app bar"
                ),
                TopAppBarPreviewState(title = "Title", isInSelectionMode = true),
            ),
        displayNames = listOf("Default", "Long title", "Selection mode"),
    )

@Preview
@Composable
private fun TopAppBarPreview(
    @PreviewParameter(TopAppBarPreviewParameterProvider::class) state: ThemedValue<TopAppBarPreviewState>
) {
    AcornTheme(state.theme) {
        TopAppBar(
            title = state.value.title,
            onNavigateUp = {},
            selectionTitle = "2 selected",
            isInSelectionMode = state.value.isInSelectionMode,
            trailingActions = {
                TopAppBarIconButton(
                    iconRes = iconsR.drawable.mozac_ic_cross_24,
                    contentDescription = stringResource(R.string.mozac_compose_base_close_button_content_description),
                    onClick = {},
                )
            },
        )
    }
}
