/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.open

import android.content.res.Configuration
import androidx.appcompat.content.res.AppCompatResources
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.rememberNestedScrollInteropConnection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.graphics.drawable.toBitmap
import mozilla.components.ui.colors.PhotonColors
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

private val TitleRowHeight = 56.dp
private val RowHeight = 48.dp

/** Size of the app icons in the "Open in…" sheet. */
internal val OpenWithIconSize = 24.dp
private val ViewTextStyle = TextStyle(fontSize = 16.sp, platformStyle = PlatformTextStyle(includeFontPadding = true))

/**
 * An app the current page can be opened in.
 *
 * @property packageName The package name of the app.
 * @property activityName The name of the activity that opens the page.
 * @property label The label of the app.
 * @property icon The icon of the app, if it could be loaded.
 */
@Immutable
data class OpenWithApp(
    val packageName: String,
    val activityName: String,
    val label: String,
    val icon: ImageBitmap?,
)

/**
 * State of the "Open in…" sheet.
 *
 * @property apps The apps to show, in the order they are shown.
 * @property store The app store offering to install Firefox, shown as the last row, or null to not show that row.
 */
@Immutable data class OpenWithUiState(val apps: List<OpenWithApp>, val store: OpenWithApp?)

/** Test tags of the "Open in…" sheet, matching the ids of the views they replace. */
object OpenWithTestTags {
    const val APPS = "apps"
    const val ICON = "icon"
    const val TITLE = "title"
}

/**
 * Content of the sheet listing the apps the current page can be opened in.
 *
 * @param state The apps to show and the optional app store row.
 * @param onAppClick Invoked with the app whose row is clicked.
 * @param onInstallFirefoxClick Invoked when the "Download Firefox" row is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the content.
 */
@Composable
fun OpenWithContent(
    state: OpenWithUiState,
    onAppClick: (OpenWithApp) -> Unit,
    onInstallFirefoxClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxWidth().semantics { testTagsAsResourceId = true }) {
        Box(
            contentAlignment = Alignment.CenterStart,
            modifier =
                Modifier.fillMaxWidth().height(TitleRowHeight).padding(horizontal = focusDimensions.paddingDefault),
        ) {
            Text(
                text = stringResource(R.string.menu_open_with_a_browser2),
                color = colorResource(R.color.primaryText),
                style = ViewTextStyle,
            )
        }
        LazyColumn(
            modifier =
                Modifier.fillMaxWidth()
                    .nestedScroll(rememberNestedScrollInteropConnection())
                    .testTag(OpenWithTestTags.APPS)
        ) {
            items(state.apps) { app ->
                OpenWithRow(
                    icon = app.icon,
                    label = app.label,
                    textColor = colorResource(R.color.primaryText),
                    onClick = { onAppClick(app) },
                )
            }
            state.store?.let { store ->
                item {
                    OpenWithRow(
                        icon = store.icon,
                        label = stringResource(R.string.download_firefox),
                        textColor = PhotonColors.White,
                        onClick = onInstallFirefoxClick,
                        modifier = Modifier.background(colorResource(R.color.firefoxInstallHint)),
                    )
                }
            }
        }
    }
}

@Composable
private fun OpenWithRow(
    icon: ImageBitmap?,
    label: String,
    textColor: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier =
            modifier
                .fillMaxWidth()
                .height(RowHeight)
                // The ripple follows the text, as nothing provides a content colour for the default one.
                .clickable(interactionSource = null, indication = ripple(color = textColor), onClick = onClick)
                .padding(horizontal = focusDimensions.paddingDefault),
    ) {
        if (icon != null) {
            Image(
                bitmap = icon,
                contentDescription = null,
                modifier = Modifier.size(OpenWithIconSize).testTag(OpenWithTestTags.ICON),
            )
        } else {
            Spacer(modifier = Modifier.size(OpenWithIconSize))
        }
        Spacer(modifier = Modifier.width(focusDimensions.paddingExtraLarge))
        Text(
            text = label,
            color = textColor,
            style = ViewTextStyle,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f).testTag(OpenWithTestTags.TITLE),
        )
    }
}

@Preview(name = "light theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "dark theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun OpenWithContentPreview() {
    OpenWithContentSample(labels = listOf("Brave", "Chrome", "Opera"), showStore = false)
}

@Preview(name = "store light theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "store dark theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun OpenWithContentStorePreview() {
    OpenWithContentSample(labels = listOf("Brave", "Chrome", "Opera"), showStore = true)
}

@Preview(name = "long label light theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "long label dark theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun OpenWithContentLongLabelPreview() {
    OpenWithContentSample(
        labels = listOf("A browser with a very long name that does not fit on one line"),
        showStore = true,
    )
}

@Composable
private fun OpenWithContentSample(labels: List<String>, showStore: Boolean) {
    val icon =
        AppCompatResources.getDrawable(LocalContext.current, iconsR.drawable.mozac_ic_globe_24)
            ?.toBitmap()
            ?.asImageBitmap()
    FocusTheme {
        OpenWithContent(
            state =
                OpenWithUiState(
                    apps = labels.map { OpenWithApp("org.example.$it", "MainActivity", it, icon) },
                    store = if (showStore) OpenWithApp("com.android.vending", "StoreActivity", "Store", icon) else null,
                ),
            onAppClick = {},
            onInstallFirefoxClick = {},
            modifier = Modifier.background(colorResource(R.color.modal_background)),
        )
    }
}
