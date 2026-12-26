/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.exceptions.trackingprotection

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.Fragment
import androidx.fragment.compose.content
import androidx.navigation.fragment.findNavController
import mozilla.components.lib.state.ext.observeAsComposableState
import mozilla.components.lib.state.helpers.StoreProvider.Companion.fragmentStore
import org.mozilla.fenix.e2e.SystemInsetsPaddedFragment
import org.mozilla.fenix.exceptions.trackingprotection.ui.TrackingProtectionExceptionsScreen
import org.mozilla.fenix.ext.hideToolbar
import org.mozilla.fenix.ext.openToBrowser
import org.mozilla.fenix.ext.requireComponents
import org.mozilla.fenix.theme.FirefoxTheme

/** Displays a list of sites that are exempted from Tracking Protection, along with controls to remove the exception. */
class TrackingProtectionExceptionsFragment : Fragment(), SystemInsetsPaddedFragment {

    private lateinit var exceptionsStore: ExceptionsFragmentStore
    private lateinit var exceptionsInteractor: DefaultTrackingProtectionExceptionsInteractor

    override fun onResume() {
        super.onResume()
        hideToolbar()
    }

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View {
        exceptionsStore =
            fragmentStore(ExceptionsFragmentState(items = emptyList())) {
                    ExceptionsFragmentStore(it)
                }
                .value

        exceptionsInteractor =
            DefaultTrackingProtectionExceptionsInteractor(
                exceptionsStore = exceptionsStore,
                trackingProtectionUseCases = requireComponents.useCases.trackingProtectionUseCases,
                openLearnMorePage = { url ->
                    findNavController().openToBrowser()
                    requireComponents.useCases.fenixBrowserUseCases.loadUrlOrSearch(
                        searchTermOrURL = url,
                        newTab = true,
                    )
                },
                navigateUp = { findNavController().popBackStack() },
            )
        exceptionsInteractor.reloadExceptions()
        return content {
            FirefoxTheme {
                val state = exceptionsStore.observeAsComposableState { it }.value
                TrackingProtectionExceptionsScreen(state = state, interactor = exceptionsInteractor)
            }
        }
    }
}
