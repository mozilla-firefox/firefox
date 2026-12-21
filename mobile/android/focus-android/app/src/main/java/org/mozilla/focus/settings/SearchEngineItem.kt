/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.unit.dp
import mozilla.components.browser.state.search.SearchEngine

private val SearchEngineIconSize = 24.dp

/**
 * A search engine as shown in the search engine settings lists.
 *
 * @property id Unique identifier of the search engine.
 * @property name Name of the search engine.
 * @property icon Icon of the search engine.
 */
@Immutable
data class SearchEngineItem(
    val id: String,
    val name: String,
    val icon: ImageBitmap,
)

/** Maps [SearchEngine]s to [SearchEngineItem]s. */
fun List<SearchEngine>.toSearchEngineItems(): List<SearchEngineItem> = map {
    SearchEngineItem(id = it.id, name = it.name, icon = it.icon.asImageBitmap())
}

/** Leading icon of a search engine row. */
@Composable
internal fun SearchEngineIcon(
    icon: ImageBitmap,
    modifier: Modifier = Modifier,
) {
    Image(
        bitmap = icon,
        contentDescription = null,
        modifier = modifier.size(SearchEngineIconSize),
    )
}
