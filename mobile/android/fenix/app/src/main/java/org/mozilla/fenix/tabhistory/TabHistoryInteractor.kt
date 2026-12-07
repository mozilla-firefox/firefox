/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabhistory

/** Handles the user interactions in the tab history sheet. */
interface TabHistoryInteractor {

    /** Jump to a specific index in the tab's history. */
    fun goToHistoryItem(item: TabHistoryItem)
}

/** The default [TabHistoryInteractor], which delegates every interaction to its [TabHistoryController]. */
class DefaultTabHistoryInteractor(private val controller: TabHistoryController) : TabHistoryInteractor {

    override fun goToHistoryItem(item: TabHistoryItem) {
        controller.handleGoToHistoryItem(item)
    }
}
