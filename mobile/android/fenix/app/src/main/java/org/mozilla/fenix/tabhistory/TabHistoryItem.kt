/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabhistory

import mozilla.components.browser.state.state.content.HistoryState

/**
 * An entry in a tab's session history.
 *
 * @property title The title of the page.
 * @property url The URL of the page.
 * @property index The position of the entry in the tab's session history.
 * @property isSelected Whether this entry is the page currently displayed in the tab.
 */
data class TabHistoryItem(
    val title: String,
    val url: String,
    val index: Int,
    val isSelected: Boolean,
)

/** Maps this [HistoryState] to the [TabHistoryItem]s displayed in the tab history sheet. */
internal fun HistoryState.toTabHistoryItems(): List<TabHistoryItem> = items.mapIndexed { index, historyItem ->
    TabHistoryItem(
        title = historyItem.title,
        url = historyItem.uri,
        index = index,
        isSelected = index == currentIndex,
    )
}
