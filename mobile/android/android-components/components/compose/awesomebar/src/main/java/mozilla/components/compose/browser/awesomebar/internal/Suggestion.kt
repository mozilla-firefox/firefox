/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.awesomebar.internal

import android.graphics.Bitmap
import android.graphics.drawable.Drawable
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.graphics.drawable.toBitmap
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.browser.awesomebar.AwesomeBarColors
import mozilla.components.compose.browser.awesomebar.AwesomeBarOrientation
import mozilla.components.compose.browser.awesomebar.AwesomeBarTestTags
import mozilla.components.compose.browser.awesomebar.R
import mozilla.components.concept.awesomebar.AwesomeBar
import mozilla.components.support.ktx.util.UrlStringUtils
import mozilla.components.ui.icons.R as iconsR

// We only show one row of text, covering at max screen width.
// Limit bigger texts that could cause slowdowns or even crashes.
private const val SUGGESTION_TEXT_MAX_LENGTH = 100

@Composable
internal fun Suggestion(
    suggestion: AwesomeBar.Suggestion,
    colors: AwesomeBarColors,
    orientation: AwesomeBarOrientation,
    onSuggestionClicked: () -> Unit,
    onAutoComplete: () -> Unit,
    onRemoveClicked: () -> Unit,
) {
    Row(
        modifier =
            Modifier.clickable { onSuggestionClicked() }
                .defaultMinSize(minHeight = AcornTheme.layout.space.static600)
                .testTag(AwesomeBarTestTags.SUGGESTION)
                .padding(start = AcornTheme.layout.space.dynamic200, end = AcornTheme.layout.space.dynamic50)
    ) {
        val icon = suggestion.icon
        if (icon != null) {
            SuggestionIcon(
                icon = icon,
                indicator = suggestion.indicatorIcon,
                modifier = Modifier.align(Alignment.CenterVertically).padding(end = 10.dp),
            )
        }
        SuggestionTitleAndDescription(
            title = suggestion.displayTitle()?.take(SUGGESTION_TEXT_MAX_LENGTH),
            description = suggestion.displayDescription()?.take(SUGGESTION_TEXT_MAX_LENGTH),
            colors = colors,
            modifier =
                Modifier.weight(1f)
                    .align(Alignment.CenterVertically)
                    .padding(vertical = AcornTheme.layout.space.static100),
        )
        if (suggestion.editSuggestion != null) {
            AutocompleteButton(
                onAutoComplete = onAutoComplete,
                orientation = orientation,
                colors = colors,
                modifier = Modifier.align(Alignment.CenterVertically),
            )
        }
        if (suggestion.isRemovalAllowed) {
            RemoveButton(
                onRemoveClicked = onRemoveClicked,
                colors = colors,
                modifier = Modifier.align(Alignment.CenterVertically),
            )
        }
    }
}

// Places titles a URL match with its URL minus one of these prefixes.
private val URL_TITLE_PREFIXES = listOf("https://www.", "http://www.", "https://", "http://")

private val AwesomeBar.Suggestion.hasBrowserOwnedUrl
    get() = flags.any { it == AwesomeBar.Suggestion.Flag.BOOKMARK || it == AwesomeBar.Suggestion.Flag.HISTORY }

/** The title to show, made readable when it is the URL of a bookmark or history entry without its prefix. */
internal fun AwesomeBar.Suggestion.displayTitle(): String? {
    if (title.isNullOrEmpty() || !hasBrowserOwnedUrl) return title
    val prefix = URL_TITLE_PREFIXES.firstOrNull { description?.startsWith(it + title) == true } ?: return title
    return UrlStringUtils.toLosslessDisplayUrl(prefix + title).removePrefix(prefix)
}

/** The description to show, with the URL of a bookmark or history entry made readable. */
internal fun AwesomeBar.Suggestion.displayDescription(): String? =
    if (hasBrowserOwnedUrl) {
        description?.let(UrlStringUtils::toLosslessDisplayUrl)
    } else {
        description
    }

@Composable
private fun SuggestionTitleAndDescription(
    title: String?,
    description: String?,
    colors: AwesomeBarColors,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier) {
        Text(
            text =
                if (title.isNullOrEmpty()) {
                    description ?: ""
                } else {
                    title
                },
            color = colors.title,
            fontSize = 15.sp,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.width(IntrinsicSize.Max).padding(start = 2.dp, end = AcornTheme.layout.space.static100),
        )
        if (description?.isNotEmpty() == true) {
            Text(
                text = description,
                color = colors.description,
                fontSize = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier =
                    Modifier.width(IntrinsicSize.Max).padding(start = 2.dp, end = AcornTheme.layout.space.static100),
            )
        }
    }
}

@Composable
private fun SuggestionIcon(
    icon: Bitmap,
    indicator: Drawable?,
    modifier: Modifier = Modifier,
) {
    Box(modifier = modifier.width(30.dp).height(38.dp)) {
        Image(
            icon.asImageBitmap(),
            contentDescription = null,
            modifier =
                Modifier.padding(top = AcornTheme.layout.space.static100)
                    .clip(RoundedCornerShape(2.dp))
                    .width(AcornTheme.layout.size.static300)
                    .height(AcornTheme.layout.size.static300),
            contentScale = ContentScale.Crop,
        )
        if (indicator != null) {
            Image(
                indicator.toBitmap().asImageBitmap(),
                contentDescription = null,
                modifier =
                    Modifier.padding(top = 22.dp, start = 14.dp)
                        .width(AcornTheme.layout.size.static200)
                        .height(AcornTheme.layout.size.static200),
            )
        }
    }
}

@Composable
@Suppress("MagicNumber")
private fun AutocompleteButton(
    onAutoComplete: () -> Unit,
    colors: AwesomeBarColors,
    orientation: AwesomeBarOrientation,
    modifier: Modifier,
) {
    Image(
        painterResource(iconsR.drawable.mozac_ic_append_up_left_24),
        colorFilter = ColorFilter.tint(colors.autocompleteIcon),
        contentDescription = stringResource(R.string.mozac_browser_awesomebar_edit_suggestion),
        modifier =
            modifier
                .size(AcornTheme.layout.size.static600)
                .rotate(
                    if (orientation == AwesomeBarOrientation.BOTTOM) {
                        270f
                    } else {
                        0f
                    }
                )
                .clickable { onAutoComplete() }
                .padding(AcornTheme.layout.space.static150),
    )
}

@Composable
private fun RemoveButton(
    onRemoveClicked: () -> Unit,
    colors: AwesomeBarColors,
    modifier: Modifier,
) {
    Image(
        painterResource(iconsR.drawable.mozac_ic_cross_24),
        colorFilter = ColorFilter.tint(colors.autocompleteIcon),
        contentDescription = stringResource(R.string.mozac_browser_awesomebar_remove_suggestion),
        modifier =
            modifier
                .size(AcornTheme.layout.size.static600)
                .clickable { onRemoveClicked() }
                .padding(AcornTheme.layout.space.static150),
    )
}
