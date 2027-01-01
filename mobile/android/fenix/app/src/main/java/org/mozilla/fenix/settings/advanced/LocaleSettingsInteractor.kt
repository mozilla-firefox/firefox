/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.advanced

import java.util.Locale

/** Interface for the language settings screen to notify about user interactions. */
interface LocaleSettingsViewInteractor {

    /** Called when the user selects [locale] from the list. */
    fun onLocaleSelected(locale: Locale)

    /** Called when the user selects the "Follow device language" entry. */
    fun onDefaultLocaleSelected()

    /** Called when the user changes the search [query]. */
    fun onSearchQueryTyped(query: String)

    /** Called when the user opens the search. */
    fun onSearchOpened()

    /** Called when the user closes the search. */
    fun onSearchClosed()

    /** Called when the user taps the navigate up button. */
    fun onNavigateUp()
}

class LocaleSettingsInteractor(
    private val controller: LocaleSettingsController,
    private val navigateUp: () -> Unit,
) : LocaleSettingsViewInteractor {

    override fun onLocaleSelected(locale: Locale) {
        controller.handleLocaleSelected(locale)
    }

    override fun onDefaultLocaleSelected() {
        controller.handleDefaultLocaleSelected()
    }

    override fun onSearchQueryTyped(query: String) {
        controller.handleSearchQueryTyped(query)
    }

    override fun onSearchOpened() {
        controller.handleSearchOpened()
    }

    override fun onSearchClosed() {
        controller.handleSearchClosed()
    }

    override fun onNavigateUp() {
        navigateUp()
    }
}
