/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.advanced

import android.content.Context
import java.util.Locale
import mozilla.components.lib.state.Action
import mozilla.components.lib.state.State
import mozilla.components.lib.state.Store
import mozilla.components.support.locale.LocaleManager

class LocaleSettingsStore(initialState: LocaleSettingsState) :
    Store<LocaleSettingsState, LocaleSettingsAction>(
        initialState,
        ::localeSettingsStateReducer,
    )

/**
 * The state of the language selection page
 *
 * @property localeList The full list of locales available
 * @property searchedLocaleList The list of locales starting with a search query
 * @property selectedLocale The current selected locale
 * @property searchQuery The text in the search field, or null when the search is closed
 */
data class LocaleSettingsState(
    val localeList: List<Locale>,
    val searchedLocaleList: List<Locale>,
    val selectedLocale: Locale,
    val searchQuery: String? = null,
) : State

fun createInitialLocaleSettingsState(context: Context): LocaleSettingsState {
    val supportedLocales = LocaleManager.getSupportedLocales()

    return LocaleSettingsState(
        supportedLocales,
        supportedLocales,
        selectedLocale = LocaleManager.getSelectedLocale(context),
    )
}

/** Actions to dispatch through the `LocaleSettingsStore` to modify `LocaleSettingsState` through the reducer. */
sealed class LocaleSettingsAction : Action {
    data class Select(val selectedItem: Locale) : LocaleSettingsAction()

    data class Search(val query: String = "") : LocaleSettingsAction()

    /** Closes the search and shows the full list of locales again. */
    data object CloseSearch : LocaleSettingsAction()
}

/**
 * Reduces the locale state from the current state and an action performed on it.
 *
 * @param state the current locale state
 * @param action the action to perform
 * @return the new locale state
 */
private fun localeSettingsStateReducer(
    state: LocaleSettingsState,
    action: LocaleSettingsAction,
): LocaleSettingsState {
    return when (action) {
        is LocaleSettingsAction.Select -> {
            state.copy(
                selectedLocale = action.selectedItem,
                searchedLocaleList = state.localeList,
                searchQuery = null,
            )
        }
        is LocaleSettingsAction.Search -> {
            val firstLocale = state.localeList.firstOrNull() ?: return state
            val query = action.query.trim()
            // drop(1) skips the "Follow device language" entry, which is always added back as the first result below.
            val searchedItems =
                state.localeList.drop(1).filter {
                    it.getDisplayLanguage(it).startsWith(query, ignoreCase = true) ||
                        it.displayLanguage.startsWith(query, ignoreCase = true)
                }
            state.copy(searchedLocaleList = listOf(firstLocale) + searchedItems, searchQuery = action.query)
        }
        is LocaleSettingsAction.CloseSearch -> {
            state.copy(searchedLocaleList = state.localeList, searchQuery = null)
        }
    }
}
