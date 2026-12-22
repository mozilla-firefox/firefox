/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.exceptions

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import org.mozilla.focus.R
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.settings.BaseComposeFragment
import org.mozilla.focus.state.AppAction

/** Settings fragment listing the websites for which tracking protection is disabled. */
class ExceptionsListFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.preference_exceptions

    private val controller by lazy {
        val trackingProtectionUseCases = requireComponents.trackingProtectionUseCases
        ExceptionsListController(
            fetchExceptions = { onResult -> trackingProtectionUseCases.fetchExceptions(onResult) },
            removeException = { exception -> trackingProtectionUseCases.removeException(exception) },
            removeAllExceptions = { onRemoved -> trackingProtectionUseCases.removeAllExceptions(onRemoved) },
            navigateUp = {
                if (isAdded) {
                    requireComponents.appStore.dispatch(
                        AppAction.NavigateUp(requireComponents.store.state.selectedTabId)
                    )
                }
            },
        )
    }

    override fun onResume() {
        super.onResume()
        controller.load()
    }

    @Composable
    override fun Content() {
        val exceptions = controller.exceptions
        val state = remember(exceptions) { ExceptionsUiState(exceptions = exceptions.toSortedItems()) }
        ExceptionsListScreen(
            state = state,
            onRemoveClick = controller::remove,
            onRemoveAllClick = controller::removeAll,
            removeAllEnabled = controller.canRemoveAll,
        )
    }
}
