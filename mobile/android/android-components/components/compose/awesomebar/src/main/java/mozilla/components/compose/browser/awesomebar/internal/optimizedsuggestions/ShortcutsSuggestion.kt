/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.awesomebar.internal.optimizedsuggestions

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.base.theme.PreviewThemeProvider
import mozilla.components.compose.base.theme.Theme
import mozilla.components.compose.browser.awesomebar.AwesomeBarTestTags
import mozilla.components.concept.awesomebar.AwesomeBar
import mozilla.components.ui.icons.R as iconsR

private val SHORTCUT_WIDTH = 64.dp

/**
 * A carousel of shortcuts.
 *
 * @param shortcuts The shortcuts to display, in order.
 * @param onShortcutClicked Invoked when the user clicks on one of the [shortcuts].
 * @param modifier The [Modifier] to be applied to the carousel.
 */
@Composable
internal fun ShortcutsSuggestion(
    shortcuts: List<AwesomeBar.Suggestion>,
    onShortcutClicked: (AwesomeBar.Suggestion) -> Unit,
    modifier: Modifier = Modifier,
) {
    LazyRow(
        modifier = modifier.fillMaxWidth(),
        contentPadding =
            PaddingValues(
                horizontal = AcornTheme.layout.space.static200,
                vertical = AcornTheme.layout.space.static100,
            ),
        horizontalArrangement = Arrangement.spacedBy(AcornTheme.layout.space.static100),
    ) {
        items(items = shortcuts, key = { it.id }) { shortcut ->
            Shortcut(shortcut = shortcut, onClick = { onShortcutClicked(shortcut) })
        }
    }
}

@Composable
private fun Shortcut(
    shortcut: AwesomeBar.Suggestion,
    onClick: () -> Unit,
) {
    Column(
        modifier = Modifier.width(SHORTCUT_WIDTH).clickable(onClick = onClick).testTag(AwesomeBarTestTags.SHORTCUT),
        verticalArrangement = Arrangement.spacedBy(AcornTheme.layout.space.static50),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        ShortcutFavicon(shortcut = shortcut)

        Text(
            text = shortcut.title?.takeIf { it.isNotEmpty() } ?: shortcut.description.orEmpty(),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
            overflow = TextOverflow.Ellipsis,
            maxLines = 1,
            style = AcornTheme.typography.caption,
        )
    }
}

@Composable
private fun ShortcutFavicon(shortcut: AwesomeBar.Suggestion) {
    Box(
        modifier =
            Modifier.background(color = MaterialTheme.colorScheme.surfaceBright, shape = CircleShape)
                .padding(AcornTheme.layout.space.static100),
        contentAlignment = Alignment.Center,
    ) {
        val icon = shortcut.icon
        if (icon != null) {
            Image(
                bitmap = icon.asImageBitmap(),
                contentDescription = null,
                modifier = Modifier.size(AcornTheme.layout.size.static300),
                contentScale = ContentScale.Crop,
            )
        } else {
            Icon(
                painter = painterResource(iconsR.drawable.mozac_ic_globe_24),
                contentDescription = null,
                modifier = Modifier.size(AcornTheme.layout.size.static300),
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Preview
@Composable
private fun ShortcutsSuggestionPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    val provider =
        object : AwesomeBar.SuggestionProvider {
            override val id: String = "preview"

            override suspend fun onInputChanged(text: String) = emptyList<AwesomeBar.SuggestionItem>()
        }

    AcornTheme(theme) {
        Surface {
            ShortcutsSuggestion(
                shortcuts =
                    listOf("Mozilla", "Firefox", "Thunderbird", "Wikipedia").map {
                        AwesomeBar.Suggestion(provider = provider, title = it)
                    },
                onShortcutClicked = {},
            )
        }
    }
}
