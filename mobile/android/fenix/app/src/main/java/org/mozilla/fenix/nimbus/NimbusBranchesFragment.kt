/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.nimbus

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.compose.material3.SnackbarHostState
import androidx.fragment.app.Fragment
import androidx.fragment.compose.content
import androidx.lifecycle.lifecycleScope
import androidx.navigation.fragment.findNavController
import androidx.navigation.fragment.navArgs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import mozilla.components.lib.state.ext.observeAsComposableState
import mozilla.components.lib.state.helpers.StoreProvider.Companion.fragmentStore
import mozilla.components.support.base.log.logger.Logger
import org.mozilla.fenix.R
import org.mozilla.fenix.e2e.SystemInsetsPaddedFragment
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.ext.hideToolbar
import org.mozilla.fenix.ext.navigateWithBreadcrumb
import org.mozilla.fenix.ext.requireComponents
import org.mozilla.fenix.nimbus.controller.NimbusBranchesController
import org.mozilla.fenix.nimbus.view.NimbusBranchesScreen
import org.mozilla.fenix.snackbar.FenixSnackbarDelegate
import org.mozilla.fenix.theme.FirefoxTheme

/** A fragment to show the branches of a Nimbus experiment. */
class NimbusBranchesFragment : Fragment(), SystemInsetsPaddedFragment {

    private val nimbusBranchesStore by
        fragmentStore(NimbusBranchesState(branches = emptyList())) { NimbusBranchesStore(it) }

    private val args by navArgs<NimbusBranchesFragmentArgs>()

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View {
        val snackbarHostState = SnackbarHostState()
        val controller =
            NimbusBranchesController(
                isTelemetryEnabled = { requireComponents.settings.isTelemetryEnabled },
                isExperimentationEnabled = { requireComponents.settings.isExperimentationEnabled },
                nimbusBranchesStore = nimbusBranchesStore,
                experiments = requireContext().components.nimbus.sdk,
                experimentId = args.experimentId,
                notifyUserToEnableExperiments = showSnackbarToEnableExperiments(snackbarHostState),
            )

        return content {
            FirefoxTheme {
                val state = nimbusBranchesStore.observeAsComposableState { it }.value

                NimbusBranchesScreen(
                    title = args.experimentName,
                    branches = state.branches,
                    selectedBranch = state.selectedBranch,
                    snackbarHostState = snackbarHostState,
                    onBranchClick = controller::onBranchItemClicked,
                    onNavigateBack = { findNavController().popBackStack() },
                )
            }
        }
    }

    /**
     * Shows a snackbar to inform the user that experiments are disabled and provides an action to navigate to the data
     * choices fragment to enable them.
     *
     * @param snackbarHostState The [SnackbarHostState] to display the snackbar in.
     * @return A lambda function that, when invoked, will display the snackbar.
     */
    private fun showSnackbarToEnableExperiments(snackbarHostState: SnackbarHostState): () -> Unit = {
        val message = getString(R.string.experiments_snackbar)
        val actionLabel = getString(R.string.experiments_snackbar_button)

        FenixSnackbarDelegate(snackbarHostState, viewLifecycleOwner.lifecycleScope, requireContext())
            .show(
                text = message,
                action = actionLabel,
                listener = {
                    findNavController()
                        .navigateWithBreadcrumb(
                            directions =
                                NimbusBranchesFragmentDirections.actionNimbusBranchesFragmentToDataChoicesFragment(),
                            navigateFrom = "NimbusBranchesController",
                            navigateTo = "ActionNimbusBranchesFragmentToDataChoicesFragment",
                            crashReporter = requireContext().components.analytics.crashReporter,
                        )
                },
            )
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        loadExperimentBranches()
    }

    override fun onResume() {
        super.onResume()
        hideToolbar()
    }

    @Suppress("TooGenericExceptionCaught")
    private fun loadExperimentBranches() {
        val experiments = requireComponents.nimbus.sdk
        val store = nimbusBranchesStore

        viewLifecycleOwner.lifecycleScope.launch(Dispatchers.IO) {
            try {
                val branches = experiments.getExperimentBranches(args.experimentId) ?: emptyList()
                val selectedBranch = experiments.getExperimentBranch(args.experimentId) ?: ""

                store.dispatch(NimbusBranchesAction.UpdateBranches(branches, selectedBranch))
            } catch (e: Throwable) {
                Logger.error("Failed to getActiveExperiments()", e)
            }
        }
    }
}
