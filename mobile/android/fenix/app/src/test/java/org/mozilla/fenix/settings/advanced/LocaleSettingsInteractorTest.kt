/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.advanced

import io.mockk.mockk
import io.mockk.verify
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

class LocaleSettingsInteractorTest {

    private lateinit var interactor: LocaleSettingsInteractor
    private val controller: LocaleSettingsController = mockk(relaxed = true)
    private var navigateUpCount = 0

    @Before
    fun setup() {
        interactor = LocaleSettingsInteractor(controller, navigateUp = { navigateUpCount++ })
    }

    @Test
    fun `locale was selected from list`() {
        val locale: Locale = mockk()

        interactor.onLocaleSelected(locale)

        verify { controller.handleLocaleSelected(locale) }
    }

    @Test
    fun `default locale was selected from list`() {
        interactor.onDefaultLocaleSelected()

        verify { controller.handleDefaultLocaleSelected() }
    }

    @Test
    fun `search query was typed`() {
        val query = "Eng"

        interactor.onSearchQueryTyped(query)

        verify { controller.handleSearchQueryTyped(query) }
    }

    @Test
    fun `WHEN the user opens the search THEN the controller handles the search being opened`() {
        interactor.onSearchOpened()

        verify { controller.handleSearchOpened() }
    }

    @Test
    fun `WHEN the user closes the search THEN the controller handles the search being closed`() {
        interactor.onSearchClosed()

        verify { controller.handleSearchClosed() }
    }

    @Test
    fun `WHEN the user taps the navigate up button THEN the navigate up callback is called once`() {
        interactor.onNavigateUp()

        assertEquals(1, navigateUpCount)
    }
}
