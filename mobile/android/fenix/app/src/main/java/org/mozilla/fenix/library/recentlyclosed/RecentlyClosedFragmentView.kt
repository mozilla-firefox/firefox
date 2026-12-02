/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.recentlyclosed

import android.view.ViewGroup
import mozilla.components.browser.state.state.recover.TabState
import org.mozilla.fenix.R
import org.mozilla.fenix.library.LibraryPageView
import org.mozilla.fenix.selection.SelectionInteractor

interface RecentlyClosedInteractor : SelectionInteractor<TabState> {
    /** Called when the view more history option is tapped. */
    fun onNavigateToHistory()

    /**
     * Called when recently closed tab is selected for deletion.
     *
     * @param tab the recently closed tab to delete.
     */
    fun onDelete(tab: TabState)
}

/** Updates the toolbar of the Recently Closed screen for the normal and multi-select modes. */
class RecentlyClosedFragmentView(container: ViewGroup) : LibraryPageView(container) {

    fun update(state: RecentlyClosedFragmentState) {
        if (state.selectedTabs.isEmpty()) {
            setUiForNormalMode(context.getString(R.string.library_recently_closed_tabs))
        } else {
            setUiForSelectingMode(context.getString(R.string.history_multi_select_title, state.selectedTabs.size))
        }
    }
}
