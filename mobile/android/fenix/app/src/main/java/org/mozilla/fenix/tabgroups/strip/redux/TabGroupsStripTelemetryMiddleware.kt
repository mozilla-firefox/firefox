/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabgroups.strip.redux

import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.fenix.GleanMetrics.TabsTray

/**
 * A [Middleware] that records telemetry for [TabGroupsStripAction]s dispatched to the [TabGroupsStripStore].
 *
 * @param isHomepageAsNewTabEnabled Whether the homepage as a new tab (HNT) feature is enabled.
 */
class TabGroupsStripTelemetryMiddleware(private val isHomepageAsNewTabEnabled: () -> Boolean) :
    Middleware<TabGroupsStripState, TabGroupsStripAction> {
    override fun invoke(
        store: Store<TabGroupsStripState, TabGroupsStripAction>,
        next: (TabGroupsStripAction) -> Unit,
        action: TabGroupsStripAction,
    ) {
        val visibleState = store.state as? TabGroupsStripState.TabGroupStripVisible

        next(action)

        if (visibleState == null) return

        when (action) {
            is TabGroupsStripAction.AddTabClicked ->
                if (isHomepageAsNewTabEnabled()) {
                    TabsTray.tabGroupStripNewTab.record(NoExtras())
                    TabsTray.tabAddedToGroup.record(TabsTray.TabAddedToGroupExtra(tabCount = 1))
                }
            is TabGroupsStripAction.TabClicked ->
                if (action.tabId != visibleState.focusedTabId) {
                    TabsTray.tabGroupStripTabClicked.record(NoExtras())
                }
            is TabGroupsStripAction.ExpandGroupClicked -> TabsTray.tabGroupStripExpanded.record(NoExtras())
            is TabGroupsStripAction.StripScrolled -> TabsTray.tabGroupStripScrolled.record(NoExtras())
            is TabGroupsStripAction.InitializeDataObservation,
            is TabGroupsStripAction.TabGroupChanged,
            is TabGroupsStripAction.TabGroupCleared -> Unit
        }
    }
}
