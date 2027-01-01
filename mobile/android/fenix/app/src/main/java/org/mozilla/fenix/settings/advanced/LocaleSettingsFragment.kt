/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.advanced

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalContext
import androidx.fragment.app.Fragment
import androidx.fragment.compose.content
import androidx.navigation.fragment.findNavController
import mozilla.components.lib.state.ext.observeAsComposableState
import mozilla.components.lib.state.helpers.StoreProvider.Companion.fragmentStore
import mozilla.components.support.ktx.android.view.hideKeyboard
import mozilla.components.support.locale.LocaleUseCases
import org.mozilla.fenix.e2e.SystemInsetsPaddedFragment
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.ext.hideToolbar
import org.mozilla.fenix.theme.FirefoxTheme

/** Settings screen allowing users to change the locale used inside the application. */
class LocaleSettingsFragment : Fragment(), SystemInsetsPaddedFragment {

    private lateinit var localeSettingsStore: LocaleSettingsStore
    private lateinit var interactor: LocaleSettingsInteractor
    private val localeSelectionChecker: LocaleSelectionChecker = DefaultLocaleSelectionChecker()

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View {
        val browserStore = requireContext().components.core.store
        val localeUseCase = LocaleUseCases(browserStore)

        localeSettingsStore =
            fragmentStore(createInitialLocaleSettingsState(requireContext())) {
                    LocaleSettingsStore(it)
                }
                .value
        interactor =
            LocaleSettingsInteractor(
                controller =
                    DefaultLocaleSettingsController(
                        activity = requireActivity(),
                        localeSettingsStore = localeSettingsStore,
                        browserStore = browserStore,
                        localeUseCase = localeUseCase,
                    ),
                navigateUp = { findNavController().popBackStack() },
            )

        return content {
            val state by localeSettingsStore.observeAsComposableState { it }

            FirefoxTheme {
                LocaleSettingsScreen(
                    state = state,
                    isSystemDefaultSelected = localeSelectionChecker.isDefaultLocaleSelected(LocalContext.current),
                    interactor = interactor,
                )
            }
        }
    }

    override fun onResume() {
        super.onResume()
        hideToolbar()
    }

    override fun onPause() {
        view?.hideKeyboard()
        super.onPause()
    }
}
