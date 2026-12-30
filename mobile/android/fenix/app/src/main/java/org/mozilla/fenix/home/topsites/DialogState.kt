/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.topsites

import mozilla.components.feature.top.sites.TopSite

/** Represents the dialog state of the homepage shortcuts. */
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
