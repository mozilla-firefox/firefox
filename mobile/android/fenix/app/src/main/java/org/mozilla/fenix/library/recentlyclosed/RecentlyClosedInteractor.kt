/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.recentlyclosed

import mozilla.components.browser.state.state.recover.TabState
import org.mozilla.fenix.browser.browsingmode.BrowsingMode
import org.mozilla.fenix.selection.SelectionInteractor

/** Handles the user interactions of the Recently closed tabs screen. */
interface RecentlyClosedInteractor : SelectionInteractor<TabState> {
    /** Called when the view more history option is tapped. */
    fun onNavigateToHistory()

    /**
     * Called when recently closed tab is selected for deletion.
     *
     * @param tab the recently closed tab to delete.
     */
    fun onDelete(tab: TabState)

    /** Called when the navigate up button in the toolbar is tapped. */
    fun onNavigateUp()

    /** Called when the close button in the toolbar is tapped. */
    fun onClose()

    /**
     * Called when the share button in the multi-select toolbar is tapped.
     *
     * @param tabs The selected recently closed tabs to share.
     */
    fun onShareTabs(tabs: Set<TabState>)

    /**
     * Called when an open in new or private tab option in the multi-select toolbar menu is tapped.
     *
     * @param tabs The selected recently closed tabs to open.
     * @param mode The [BrowsingMode] to open the tabs in.
     */
    fun onOpenTabs(tabs: Set<TabState>, mode: BrowsingMode)

    /**
     * Called when the delete option in the multi-select toolbar menu is tapped.
     *
     * @param tabs The selected recently closed tabs to delete.
     */
    fun onDeleteTabs(tabs: Set<TabState>)
}
