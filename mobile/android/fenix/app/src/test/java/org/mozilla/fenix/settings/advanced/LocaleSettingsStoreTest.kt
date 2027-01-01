/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.advanced

import java.util.Locale
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

class LocaleSettingsStoreTest {

    private lateinit var localeSettingsStore: LocaleSettingsStore
    private val selectedLocale = Locale.Builder().setLanguage("en").setRegion("UK").build()
    private val otherLocale = Locale.Builder().setLanguage("fr").build()

    @Before
    fun setup() {
        val localeList =
            listOf(
                Locale.Builder().setLanguage("fr").build(), // default
                otherLocale,
                selectedLocale,
            )

        localeSettingsStore = LocaleSettingsStore(LocaleSettingsState(localeList, localeList, selectedLocale))
    }

    @Test
    fun `change selected locale`() = runTest {
        localeSettingsStore.dispatch(LocaleSettingsAction.Select(otherLocale))

        assertEquals(otherLocale, localeSettingsStore.state.selectedLocale)
    }

    @Test
    fun `change selected list by search query`() = runTest {
        localeSettingsStore.dispatch(LocaleSettingsAction.Search("Eng"))

        assertEquals(2, localeSettingsStore.state.searchedLocaleList.size)
        assertEquals(selectedLocale, localeSettingsStore.state.searchedLocaleList[1])
    }

    @Test
    fun `GIVEN search list is amended WHEN locale selected THEN reset search list`() = runTest {
        localeSettingsStore.dispatch(LocaleSettingsAction.Search("Eng"))
        assertEquals(2, localeSettingsStore.state.searchedLocaleList.size)

        localeSettingsStore.dispatch(LocaleSettingsAction.Search("fr"))
        localeSettingsStore.dispatch(LocaleSettingsAction.Select(otherLocale))

        assertEquals(localeSettingsStore.state.localeList.size, localeSettingsStore.state.searchedLocaleList.size)
    }

    @Test
    fun `WHEN the user types a query THEN the query is kept in the state for the search field to show`() {
        localeSettingsStore.dispatch(LocaleSettingsAction.Search("Eng"))

        assertEquals("Eng", localeSettingsStore.state.searchQuery)
    }

    @Test
    fun `WHEN the query is empty THEN the full list is shown without a duplicate device locale`() {
        localeSettingsStore.dispatch(LocaleSettingsAction.Search(""))

        assertEquals("", localeSettingsStore.state.searchQuery)
        assertEquals(localeSettingsStore.state.localeList, localeSettingsStore.state.searchedLocaleList)
    }

    @Test
    fun `WHEN the user types a query surrounded by spaces THEN the filter ignores the spaces and the state keeps them for the search field to show`() {
        localeSettingsStore.dispatch(LocaleSettingsAction.Search(" English "))

        assertEquals(" English ", localeSettingsStore.state.searchQuery)
        assertEquals(selectedLocale, localeSettingsStore.state.searchedLocaleList.last())
    }

    @Test
    fun `GIVEN a search query WHEN the user closes the search THEN the query is cleared and the full list is shown again`() {
        localeSettingsStore.dispatch(LocaleSettingsAction.Search("Eng"))

        localeSettingsStore.dispatch(LocaleSettingsAction.CloseSearch)

        assertNull(localeSettingsStore.state.searchQuery)
        assertEquals(localeSettingsStore.state.localeList, localeSettingsStore.state.searchedLocaleList)
    }

    @Test
    fun `GIVEN a search query WHEN the user selects a locale THEN the query is cleared to close the search`() {
        localeSettingsStore.dispatch(LocaleSettingsAction.Search("fr"))

        localeSettingsStore.dispatch(LocaleSettingsAction.Select(otherLocale))

        assertNull(localeSettingsStore.state.searchQuery)
    }
}
