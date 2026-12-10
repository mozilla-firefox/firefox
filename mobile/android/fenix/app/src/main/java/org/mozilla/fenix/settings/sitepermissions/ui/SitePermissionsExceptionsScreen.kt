/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.sitepermissions.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.paging.LoadState
import androidx.paging.LoadStates
import androidx.paging.PagingData
import androidx.paging.compose.LazyPagingItems
import androidx.paging.compose.collectAsLazyPagingItems
import androidx.paging.compose.itemKey
import kotlinx.coroutines.flow.flowOf
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.button.DestructiveButton
import mozilla.components.compose.base.list.FaviconListItem
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.concept.engine.permission.SitePermissions
import mozilla.components.support.ktx.kotlin.stripDefaultPort
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

internal const val SITE_PERMISSIONS_EXCEPTIONS_LIST_TEST_TAG = "site_permissions_exceptions_list"
internal const val SITE_PERMISSIONS_EXCEPTIONS_ITEM_TEST_TAG = "site_permissions_exceptions_item"

/**
 * The site permissions exceptions screen, listing the sites with permissions that differ from the defaults.
 *
 * @param exceptions The paged [SitePermissions] to display.
 * @param onExceptionClick Invoked when a site is clicked, to open its permissions.
 * @param onClearAllClick Invoked when the button to clear the permissions on all sites is clicked.
 */
@Composable
internal fun SitePermissionsExceptionsScreen(
    exceptions: LazyPagingItems<SitePermissions>,
    onExceptionClick: (SitePermissions) -> Unit,
    onClearAllClick: () -> Unit,
) {
    val loadState = exceptions.loadState
    when {
        exceptions.itemCount > 0 ->
            SitePermissionsExceptionsList(
                exceptions = exceptions,
                onExceptionClick = onExceptionClick,
                onClearAllClick = onClearAllClick,
            )
        loadState.refresh is LoadState.Loading -> SitePermissionsExceptionsLoading()
        loadState.refresh is LoadState.NotLoading && loadState.append.endOfPaginationReached ->
            SitePermissionsExceptionsEmptyState()
    }
}

@Composable
private fun SitePermissionsExceptionsLoading() {
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator()
    }
}

@Composable
private fun SitePermissionsExceptionsEmptyState() {
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Text(
            text = stringResource(R.string.no_site_exceptions),
            color = MaterialTheme.colorScheme.onSurface,
            style = FirefoxTheme.typography.headline6,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun SitePermissionsExceptionsList(
    exceptions: LazyPagingItems<SitePermissions>,
    onExceptionClick: (SitePermissions) -> Unit,
    onClearAllClick: () -> Unit,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize().testTag(SITE_PERMISSIONS_EXCEPTIONS_LIST_TEST_TAG),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        items(count = exceptions.itemCount, key = exceptions.itemKey { it.origin }) { index ->
            val exception = exceptions[index] ?: return@items
            val origin = exception.origin.stripDefaultPort()

            FaviconListItem(
                label = origin,
                url = exception.origin,
                modifier =
                    Modifier.width(FirefoxTheme.layout.size.containerMaxWidth)
                        .testTag("$SITE_PERMISSIONS_EXCEPTIONS_ITEM_TEST_TAG.$origin"),
                onClick = { onExceptionClick(exception) },
            )
        }

        item {
            DestructiveButton(
                text = stringResource(R.string.clear_permissions_on_all_sites),
                modifier =
                    Modifier.width(FirefoxTheme.layout.size.containerMaxWidth)
                        .padding(
                            start = FirefoxTheme.layout.space.dynamic200,
                            top = FirefoxTheme.layout.space.static300,
                            end = FirefoxTheme.layout.space.dynamic200,
                            bottom = FirefoxTheme.layout.space.static200,
                        ),
                onClick = onClearAllClick,
            )
        }
    }
}

private class SitePermissionsExceptionsScreenPreviewParameterProvider :
    ThemedValueProvider<List<SitePermissions>>(
        baseValues = sequenceOf(exceptions, emptyList()),
        displayNames = listOf("Exceptions", "Empty"),
    ) {
    private companion object {
        val exceptions =
            listOf(
                SitePermissions(origin = "https://www.mozilla.org:443", savedAt = 0),
                SitePermissions(origin = "https://developer.mozilla.org:443", savedAt = 0),
                SitePermissions(origin = "http://example.com:8080", savedAt = 0),
            )
    }
}

@FlexibleWindowPreview
@Composable
private fun SitePermissionsExceptionsScreenPreview(
    @PreviewParameter(SitePermissionsExceptionsScreenPreviewParameterProvider::class)
    exceptions: ThemedValue<List<SitePermissions>>
) {
    FirefoxTheme(exceptions.theme) {
        Surface {
            SitePermissionsExceptionsScreen(
                exceptions =
                    flowOf(
                            PagingData.from(
                                data = exceptions.value,
                                sourceLoadStates =
                                    LoadStates(
                                        refresh = LoadState.NotLoading(endOfPaginationReached = false),
                                        prepend = LoadState.NotLoading(endOfPaginationReached = true),
                                        append = LoadState.NotLoading(endOfPaginationReached = true),
                                    ),
                            )
                        )
                        .collectAsLazyPagingItems(),
                onExceptionClick = {},
                onClearAllClick = {},
            )
        }
    }
}
