/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.topsites.store

import mozilla.components.feature.top.sites.TopSite
import mozilla.components.lib.state.State

/**
 * The UI state of the shortcuts.
 *
 * @property topSites The list of [TopSite] to display.
 * @property popularSites The list of [PopularSite] to suggest when adding a shortcut.
 * @property dialogState The current dialog being displayed.
 */
data class ShortcutsState(
    val topSites: List<TopSite>,
    val popularSites: List<PopularSite> = emptyList(),
    val dialogState: DialogState = DialogState.Closed,
) : State {
    companion object {
        val INITIAL = ShortcutsState(topSites = emptyList())
    }
}

/** Represents the dialog state of the shortcuts screen. */
sealed interface DialogState {
    /** The bottom sheet for adding a shortcut. */
    data object AddShortcutBottomSheet : DialogState

    /** The dialog for entering a new website shortcut's details. */
    data object AddShortcut : DialogState

    /**
     * The dialog for editing an existing shortcut's details.
     *
     * @property topSite The [TopSite] being edited.
     */
    data class EditShortcut(val topSite: TopSite) : DialogState

    /** No dialog is being shown. */
    data object Closed : DialogState
}
