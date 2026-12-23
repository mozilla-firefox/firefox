/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.autocomplete

import android.os.Bundle
import android.view.View
import androidx.annotation.StringRes
import androidx.compose.foundation.layout.RowScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import mozilla.components.browser.domains.CustomDomains
import mozilla.components.browser.domains.Domain
import mozilla.components.support.ktx.android.view.hideKeyboard
import org.mozilla.focus.GleanMetrics.Autocomplete
import org.mozilla.focus.R
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.settings.BaseComposeFragment
import org.mozilla.focus.state.AppAction
import org.mozilla.focus.utils.ViewUtils

/**
 * Fragment showing settings UI to add custom autocomplete domains.
 *
 * @see AutocompleteAddScreen
 */
class AutocompleteAddFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.preference_autocomplete_title_add

    private var uiState by mutableStateOf(AutocompleteAddUiState(domain = ""))

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        savedInstanceState?.let { uiState = uiState.copy(domain = it.getString(DOMAIN_KEY).orEmpty()) }
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        view.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)

        outState.putString(DOMAIN_KEY, uiState.domain)
    }

    override fun onPause() {
        activity?.currentFocus?.hideKeyboard()
        super.onPause()
    }

    @Composable
    override fun Content() {
        AutocompleteAddScreen(state = uiState, onDomainChange = ::onDomainChange, onSave = ::saveDomain)
    }

    @Composable
    override fun RowScope.TopBarActions() {
        AutocompleteAddActions(onSaveClick = ::saveDomain)
    }

    private fun onDomainChange(domain: String) {
        uiState = uiState.copy(domain = domain, error = null)
    }

    private fun saveDomain() {
        val domain = uiState.domain.trim()
        val error = validateCustomDomain(domain, CustomDomains.load(requireContext()))
        if (error != null) {
            uiState = uiState.copy(error = error)
            return
        }

        CustomDomains.add(requireContext().applicationContext, domain)
        Autocomplete.domainAdded.add()

        ViewUtils.showBrandedSnackbar(requireView(), R.string.preference_autocomplete_add_confirmation, 0)

        requireComponents.appStore.dispatch(AppAction.NavigateUp(requireComponents.store.state.selectedTabId))
    }

    private companion object {
        const val DOMAIN_KEY = "domain"
    }
}

/**
 * Validates a custom autocomplete URL to add.
 *
 * @param input The URL entered by the user. It is validated once trimmed.
 * @param existing The custom URLs already saved, which can't be added again (case-sensitive).
 * @return The error message of an invalid [input], or `null` when it is valid.
 */
@StringRes
internal fun validateCustomDomain(input: String, existing: List<String>): Int? {
    val domain = input.trim()
    return when {
        domain.isEmpty() || runCatching { Domain.create(domain) }.isFailure ->
            R.string.preference_autocomplete_add_error
        domain in existing -> R.string.preference_autocomplete_duplicate_url_error
        else -> null
    }
}
