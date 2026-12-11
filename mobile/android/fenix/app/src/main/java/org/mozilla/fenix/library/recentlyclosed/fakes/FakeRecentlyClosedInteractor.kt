/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.recentlyclosed.fakes

import mozilla.components.browser.state.state.recover.TabState
import org.mozilla.fenix.browser.browsingmode.BrowsingMode
import org.mozilla.fenix.library.recentlyclosed.RecentlyClosedInteractor

/** A [RecentlyClosedInteractor] for previews and tests that records every interaction it receives. */
internal class FakeRecentlyClosedInteractor : RecentlyClosedInteractor {
    var navigateToHistoryCount = 0
        private set

    var navigateUpCount = 0
        private set

    var closeCount = 0
        private set

    val opened = mutableListOf<TabState>()
    val selected = mutableListOf<TabState>()
    val deselected = mutableListOf<TabState>()
    val deleted = mutableListOf<TabState>()
    val sharedTabs = mutableListOf<Set<TabState>>()
    val openedTabs = mutableListOf<Pair<Set<TabState>, BrowsingMode>>()
    val deletedTabs = mutableListOf<Set<TabState>>()

    override fun onNavigateToHistory() {
        navigateToHistoryCount++
    }

    override fun onDelete(tab: TabState) {
        deleted.add(tab)
    }

    override fun open(item: TabState) {
        opened.add(item)
    }

    override fun select(item: TabState) {
        selected.add(item)
    }

    override fun deselect(item: TabState) {
        deselected.add(item)
    }

    override fun onNavigateUp() {
        navigateUpCount++
    }

    override fun onClose() {
        closeCount++
    }

    override fun onShareTabs(tabs: Set<TabState>) {
        sharedTabs.add(tabs)
    }

    override fun onOpenTabs(tabs: Set<TabState>, mode: BrowsingMode) {
        openedTabs.add(tabs to mode)
    }

    override fun onDeleteTabs(tabs: Set<TabState>) {
        deletedTabs.add(tabs)
    }
}
