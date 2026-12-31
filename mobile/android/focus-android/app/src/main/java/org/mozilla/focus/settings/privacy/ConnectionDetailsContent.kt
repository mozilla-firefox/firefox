/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import android.content.res.Configuration
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.SemanticsPropertyKey
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.button.IconButton
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

private val FaviconSize = 40.dp

// The back button's 48dp touch target overflows the 40dp box the icon is centred in by 4dp on each side.
private val BackButtonOverflow = 4.dp

/** The drawable of the connection security icon, exposed to tests. */
internal val SecurityIconKey = SemanticsPropertyKey<Int>("SecurityIcon")

/**
 * State of the connection details panel.
 *
 * @property title The title of the current website.
 * @property url The full URL of the current website.
 * @property isConnectionSecure Whether the connection to the current website is secure.
 */
@Immutable data class ConnectionDetailsUiState(val title: String, val url: String, val isConnectionSecure: Boolean)

/** Test tags of the connection details panel, matching the ids of the views they replace. */
object ConnectionDetailsTestTags {
    const val DETAILS_BACK = "details_back"
    const val SITE_FAVICON = "site_favicon"
    const val SITE_TITLE = "site_title"
    const val SITE_FULL_URL = "site_full_url"
    const val SECURITY_INFO = "security_info"
}

/**
 * Content of the panel that shows the title and the URL of the current website and whether the connection to it is
 * secure.
 *
 * @param state The website and connection details to show.
 * @param onBackClick Invoked when the back button is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the content.
 * @param favicon The favicon of the website, drawn in a 24dp box. It is decorative, so it should have no content
 *   description.
 */
@Composable
fun ConnectionDetailsContent(
    state: ConnectionDetailsUiState,
    onBackClick: () -> Unit,
    modifier: Modifier = Modifier,
    favicon: @Composable () -> Unit = {},
) {
    Row(
        modifier =
            modifier.fillMaxWidth().semantics { testTagsAsResourceId = true }.padding(focusDimensions.paddingDefault)
    ) {
        IconButton(
            onClick = onBackClick,
            contentDescription = stringResource(R.string.go_back),
            modifier =
                Modifier.offset(x = -BackButtonOverflow, y = -BackButtonOverflow)
                    .testTag(ConnectionDetailsTestTags.DETAILS_BACK),
        ) {
            Image(painter = painterResource(iconsR.drawable.mozac_ic_back_24), contentDescription = null)
        }
        Column(
            modifier =
                Modifier.weight(1f).padding(start = focusDimensions.paddingListHorizontal - BackButtonOverflow * 2)
        ) {
            SiteTitle(title = state.title, favicon = favicon)
            PanelText(
                text = state.url,
                modifier =
                    Modifier.padding(start = focusDimensions.paddingTiny)
                        .testTag(ConnectionDetailsTestTags.SITE_FULL_URL),
            )
            SecurityInfo(isConnectionSecure = state.isConnectionSecure)
        }
    }
}

@Composable
private fun SiteTitle(title: String, favicon: @Composable () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Box(
            modifier =
                Modifier.size(FaviconSize)
                    .padding(focusDimensions.paddingSmall)
                    .testTag(ConnectionDetailsTestTags.SITE_FAVICON)
        ) {
            favicon()
        }
        PanelText(
            text = title,
            modifier =
                Modifier.weight(1f)
                    .padding(start = focusDimensions.paddingSmall)
                    .testTag(ConnectionDetailsTestTags.SITE_TITLE),
        )
    }
}

@Composable
private fun SecurityInfo(isConnectionSecure: Boolean) {
    val icon = if (isConnectionSecure) iconsR.drawable.mozac_ic_lock_24 else iconsR.drawable.mozac_ic_warning_fill_24
    val text = if (isConnectionSecure) R.string.secure_connection else R.string.insecure_connection
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier =
            Modifier.fillMaxWidth()
                .semantics(mergeDescendants = true) {}
                .testTag(ConnectionDetailsTestTags.SECURITY_INFO)
                .padding(vertical = focusDimensions.paddingSmall),
    ) {
        Image(
            painter = painterResource(icon),
            contentDescription = null,
            modifier = Modifier.semantics { this[SecurityIconKey] = icon },
        )
        Text(
            text = stringResource(text),
            color = colorResource(R.color.primaryText),
            style = PanelTitleTextStyle,
            modifier = Modifier.weight(1f).padding(start = focusDimensions.paddingSmall),
        )
    }
}

@Composable
private fun PanelText(text: String, modifier: Modifier = Modifier) {
    Text(
        text = text,
        color = colorResource(R.color.primaryText),
        style = PanelTitleTextStyle,
        modifier = modifier.fillMaxWidth().padding(vertical = focusDimensions.paddingSmall),
    )
}

@Preview(name = "secure light theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "secure dark theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun ConnectionDetailsContentSecurePreview() {
    ConnectionDetailsContentSample(
        ConnectionDetailsUiState(
            title = "Mozilla - Internet for people, not profit",
            url = "https://www.mozilla.org/en-US/",
            isConnectionSecure = true,
        )
    )
}

@Preview(name = "not secure light theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "not secure dark theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun ConnectionDetailsContentNotSecurePreview() {
    ConnectionDetailsContentSample(
        ConnectionDetailsUiState(title = "Example Domain", url = "http://example.com/", isConnectionSecure = false)
    )
}

@Composable
private fun ConnectionDetailsContentSample(state: ConnectionDetailsUiState) {
    FocusTheme {
        ConnectionDetailsContent(
            state = state,
            onBackClick = {},
            modifier = Modifier.background(colorResource(R.color.modal_background)),
            favicon = {
                Image(painter = painterResource(iconsR.drawable.mozac_ic_globe_24), contentDescription = null)
            },
        )
    }
}
