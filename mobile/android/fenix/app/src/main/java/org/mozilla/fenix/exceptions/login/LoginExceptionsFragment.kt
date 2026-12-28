/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.exceptions.login

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.Fragment
import androidx.fragment.compose.content
import androidx.lifecycle.asLiveData
import androidx.lifecycle.lifecycleScope
import androidx.navigation.fragment.findNavController
import mozilla.components.lib.state.ext.observeAsComposableState
import mozilla.components.lib.state.helpers.StoreProvider.Companion.fragmentStore
import org.mozilla.fenix.e2e.SystemInsetsPaddedFragment
import org.mozilla.fenix.exceptions.login.ui.LoginExceptionsScreen
import org.mozilla.fenix.ext.hideToolbar
import org.mozilla.fenix.ext.requireComponents
import org.mozilla.fenix.theme.FirefoxTheme

/** Displays a list of sites that are exempted from saving logins, along with controls to remove the exception. */
class LoginExceptionsFragment : Fragment(), SystemInsetsPaddedFragment {
    private lateinit var exceptionsStore: ExceptionsFragmentStore
    private lateinit var exceptionsInteractor: LoginExceptionsInteractor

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
            DefaultLoginExceptionsInteractor(
                scope = viewLifecycleOwner.lifecycleScope,
                loginExceptionStorage = requireComponents.core.loginExceptionStorage,
                navigateUp = { findNavController().popBackStack() },
            )
        subscribeToLoginExceptions()
        return content {
            FirefoxTheme {
                val state = exceptionsStore.observeAsComposableState { it }.value
                LoginExceptionsScreen(state = state, interactor = exceptionsInteractor)
            }
        }
    }

    private fun subscribeToLoginExceptions() {
        requireComponents.core.loginExceptionStorage.getLoginExceptions().asLiveData().observe(viewLifecycleOwner) {
            exceptions ->
            exceptionsStore.dispatch(ExceptionsFragmentAction.Change(exceptions))
        }
    }
}
