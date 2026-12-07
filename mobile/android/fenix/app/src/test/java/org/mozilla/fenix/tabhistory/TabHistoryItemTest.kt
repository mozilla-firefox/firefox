/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabhistory

import mozilla.components.browser.state.state.content.HistoryState
import mozilla.components.concept.engine.history.HistoryItem
import org.junit.Assert.assertEquals
import org.junit.Test

class TabHistoryItemTest {

    @Test
    fun `WHEN a history state is mapped THEN every entry keeps its position and only the current entry is selected`() {
        val historyState =
            HistoryState(
                items =
                    listOf(
                        HistoryItem(title = "Mozilla", uri = "https://www.mozilla.org"),
                        HistoryItem(title = "Example", uri = "https://example.com"),
                    ),
                currentIndex = 1,
            )

        assertEquals(
            listOf(
                TabHistoryItem(title = "Mozilla", url = "https://www.mozilla.org", index = 0, isSelected = false),
                TabHistoryItem(title = "Example", url = "https://example.com", index = 1, isSelected = true),
            ),
            historyState.toTabHistoryItems(),
        )
    }
}
