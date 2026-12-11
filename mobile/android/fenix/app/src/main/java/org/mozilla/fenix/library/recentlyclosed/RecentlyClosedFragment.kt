/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.recentlyclosed

import android.content.Intent
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.activity.result.ActivityResultLauncher
import androidx.fragment.app.Fragment
import androidx.fragment.compose.content
import androidx.lifecycle.lifecycleScope
import androidx.navigation.fragment.findNavController
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import mozilla.components.lib.state.ext.flowScoped
import mozilla.components.lib.state.ext.observeAsComposableState
import mozilla.components.lib.state.helpers.StoreProvider.Companion.fragmentStore
import mozilla.components.support.base.feature.UserInteractionHandler
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.fenix.GleanMetrics.RecentlyClosedTabs
import org.mozilla.fenix.HomeActivity
import org.mozilla.fenix.e2e.SystemInsetsPaddedFragment
import org.mozilla.fenix.ext.hideToolbar
import org.mozilla.fenix.ext.requireComponents
import org.mozilla.fenix.library.recentlyclosed.ui.RecentlyClosedScreen
import org.mozilla.fenix.pbmlock.registerForVerification
import org.mozilla.fenix.pbmlock.verifyUser
import org.mozilla.fenix.theme.FirefoxTheme

/** Screen showing all recently closed tabs. */
class RecentlyClosedFragment : Fragment(), UserInteractionHandler, SystemInsetsPaddedFragment {
    private lateinit var recentlyClosedFragmentStore: RecentlyClosedFragmentStore
    private lateinit var recentlyClosedInteractor: RecentlyClosedFragmentInteractor
    private lateinit var recentlyClosedController: RecentlyClosedController

    private val verificationResultLauncher: ActivityResultLauncher<Intent> =
        registerForVerification(onVerified = ::onPrivateAccessVerified)

    override fun onResume() {
        super.onResume()
        hideToolbar()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        RecentlyClosedTabs.opened.record(NoExtras())
    }

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View {
        recentlyClosedFragmentStore =
            fragmentStore(
                    RecentlyClosedFragmentState(
                        items = listOf(),
                        selectedTabs = emptySet(),
                    )
                ) {
                    RecentlyClosedFragmentStore(it)
                }
                .value
        recentlyClosedController =
            DefaultRecentlyClosedController(
                appStore = requireComponents.appStore,
                browsingModeManager = (requireActivity() as HomeActivity).browsingModeManager,
                navController = findNavController(),
                browserStore = requireComponents.core.store,
                recentlyClosedStore = recentlyClosedFragmentStore,
                tabsUseCases = requireComponents.useCases.tabsUseCases,
                recentlyClosedTabsStorage = requireComponents.core.recentlyClosedTabsStorage.value,
                shareUseCases = requireComponents.useCases.shareUseCases,
                fenixBrowserUseCases = requireComponents.useCases.fenixBrowserUseCases,
                requestPrivateAccess = ::requestPrivateAccess,
                lifecycleScope = lifecycleScope,
            )
        recentlyClosedInteractor = RecentlyClosedFragmentInteractor(recentlyClosedController)

        return content {
            FirefoxTheme {
                val state = recentlyClosedFragmentStore.observeAsComposableState { it }.value
                RecentlyClosedScreen(state = state, interactor = recentlyClosedInteractor)
            }
        }
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        requireComponents.core.store.flowScoped(viewLifecycleOwner, Dispatchers.Main) { flow ->
            flow
                .map { state -> state.closedTabs }
                .distinctUntilChanged()
                .collect { tabs ->
                    recentlyClosedFragmentStore.dispatch(RecentlyClosedFragmentAction.Change(tabs))
                }
        }
    }

    private fun requestPrivateAccess() {
        verifyUser(fallbackVerification = verificationResultLauncher, onVerified = ::onPrivateAccessVerified)
    }

    private fun onPrivateAccessVerified() {
        recentlyClosedController.handlePrivateAccessVerified()
    }

    override fun onBackPressed(): Boolean {
        return recentlyClosedController.handleBackPressed()
    }
}
