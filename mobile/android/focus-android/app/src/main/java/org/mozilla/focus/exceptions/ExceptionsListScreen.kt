/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.exceptions

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.button.IconButton
import mozilla.components.concept.engine.content.blocking.TrackingProtectionException
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.autocomplete.AutocompleteDomainFormatter
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusColors
import org.mozilla.focus.ui.theme.focusDimensions

private const val REMOVE_ALL_DISABLED_ALPHA = 0.5f
private val RowMinHeight = 48.dp
private val DescriptionBottomPadding = 12.dp
private val RemoveAllButtonVerticalPadding = 12.dp

// Keeps the remove icon 16dp from the end of the row, inside the 48dp touch target of its button.
private val RemoveButtonEndPadding = 4.dp

/**
 * A website for which tracking protection is disabled.
 *
 * @property url URL of the exception.
 * @property domain The URL as shown, without scheme or "www.".
 */
@Immutable
data class ExceptionItem(
    val url: String,
    val domain: String,
)

/**
 * State of the tracking protection exceptions screen.
 *
 * @property exceptions The exceptions, sorted by their domain.
 */
@Immutable data class ExceptionsUiState(val exceptions: List<ExceptionItem>)

/** Test tags of the tracking protection exceptions screen. */
object ExceptionsTestTags {
    const val LIST = "exceptions_list"
    const val ROW = "exceptions_row"
    const val REMOVE = "exceptions_remove"
    const val REMOVE_ALL = "exceptions_remove_all"
}

/** The exceptions as [ExceptionItem]s, sorted by their domain, ignoring case. */
internal fun List<TrackingProtectionException>.toSortedItems(): List<ExceptionItem> = map { exception ->
    ExceptionItem(url = exception.url, domain = AutocompleteDomainFormatter.format(exception.url))
}
    .sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.domain })

/**
 * Screen listing the websites for which tracking protection is disabled, each with a button removing it, and a button
 * removing all of them. It follows the exceptions screen of Fenix, in the style of Focus.
 *
 * @param state The [ExceptionsUiState] to display.
 * @param onRemoveClick Invoked with the exception whose remove button is clicked.
 * @param onRemoveAllClick Invoked when the "Remove all websites" button is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 * @param removeAllEnabled Whether the "Remove all websites" button can be clicked.
 */
@Composable
fun ExceptionsListScreen(
    state: ExceptionsUiState,
    onRemoveClick: (ExceptionItem) -> Unit,
    onRemoveAllClick: () -> Unit,
    modifier: Modifier = Modifier,
    removeAllEnabled: Boolean = true,
) {
    LazyColumn(
        modifier = modifier.fillMaxSize().testTag(ExceptionsTestTags.LIST).semantics { testTagsAsResourceId = true }
    ) {
        item {
            Text(
                text = stringResource(R.string.preference_exceptions_description),
                color = colorResource(R.color.secondaryText),
                style = MaterialTheme.typography.bodyMedium,
                modifier =
                    Modifier.fillMaxWidth()
                        .padding(
                            start = focusDimensions.paddingDefault,
                            top = focusDimensions.paddingDefault,
                            end = focusDimensions.paddingDefault,
                            bottom = DescriptionBottomPadding,
                        ),
            )
        }
        // Not keyed by URL, like in Fenix: the same URL can be an exception twice.
        items(state.exceptions) { exception ->
            ExceptionRow(exception = exception, onRemoveClick = { onRemoveClick(exception) })
        }
        item { RemoveAllButton(enabled = removeAllEnabled, onClick = onRemoveAllClick) }
    }
}

@Composable
private fun ExceptionRow(exception: ExceptionItem, onRemoveClick: () -> Unit) {
    Row(
        modifier =
            Modifier.fillMaxWidth()
                .heightIn(min = RowMinHeight)
                .padding(start = focusDimensions.paddingDefault, end = RemoveButtonEndPadding)
                .testTag(ExceptionsTestTags.ROW),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = exception.domain,
            color = colorResource(R.color.primaryText),
            style = MaterialTheme.typography.bodyLarge,
            maxLines = 1,
            overflow = TextOverflow.MiddleEllipsis,
            modifier = Modifier.weight(1f),
        )
        IconButton(
            onClick = onRemoveClick,
            contentDescription =
                stringResource(R.string.preference_exceptions_remove_content_description, exception.domain),
            modifier = Modifier.testTag(ExceptionsTestTags.REMOVE),
            colors = IconButtonDefaults.iconButtonColors(contentColor = focusColors.toolbarColor),
        ) {
            Icon(painter = painterResource(iconsR.drawable.mozac_ic_cross_24), contentDescription = null)
        }
    }
}

@Composable
private fun RemoveAllButton(enabled: Boolean, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        enabled = enabled,
        colors =
            ButtonDefaults.buttonColors(
                containerColor = colorResource(R.color.colorErase),
                contentColor = Color.White,
                disabledContainerColor = colorResource(R.color.colorErase),
                disabledContentColor = Color.White,
            ),
        contentPadding =
            PaddingValues(horizontal = focusDimensions.paddingLarge, vertical = RemoveAllButtonVerticalPadding),
        modifier =
            Modifier.padding(
                    start = focusDimensions.paddingDefault,
                    top = focusDimensions.paddingLarge,
                    end = focusDimensions.paddingDefault,
                    bottom = focusDimensions.paddingDefault,
                )
                .alpha(if (enabled) 1f else REMOVE_ALL_DISABLED_ALPHA)
                .testTag(ExceptionsTestTags.REMOVE_ALL),
    ) {
        Text(text = stringResource(R.string.preference_exceptions_remove_all_button_label))
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun ExceptionsListScreenPreview() {
    FocusTheme {
        ExceptionsListScreen(
            state =
                ExceptionsUiState(
                    exceptions =
                        listOf("example.com", "mozilla.org", "wikipedia.org").map {
                            ExceptionItem(url = it, domain = it)
                        }
                ),
            onRemoveClick = {},
            onRemoveAllClick = {},
            modifier = Modifier.background(colorResource(R.color.settings_background)),
        )
    }
}
