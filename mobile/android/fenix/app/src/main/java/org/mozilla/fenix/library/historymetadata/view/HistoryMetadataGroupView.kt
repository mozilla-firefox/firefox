/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.historymetadata.view

import android.view.ViewGroup
import org.mozilla.fenix.R
import org.mozilla.fenix.library.LibraryPageView
import org.mozilla.fenix.library.historymetadata.HistoryMetadataGroupFragmentState

/** Updates the toolbar of the history search group screen for the normal and multi-select modes. */
class HistoryMetadataGroupView(
    container: ViewGroup,
    val title: String,
) : LibraryPageView(container) {

    /** Updates the toolbar based on the given [HistoryMetadataGroupFragmentState]. */
    fun update(state: HistoryMetadataGroupFragmentState) {
        val selectedCount = state.items.count { it.selected }

        if (selectedCount == 0) {
            setUiForNormalMode(title)
        } else {
            setUiForSelectingMode(context.getString(R.string.history_multi_select_title, selectedCount))
        }
    }
}
