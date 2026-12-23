/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.autocomplete

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.mozilla.focus.R

class CustomDomainValidationTest {

    private val existing = listOf("mozilla.org", "https://www.example.com")

    @Test
    fun `GIVEN an empty input THEN the add error is returned`() {
        assertEquals(R.string.preference_autocomplete_add_error, validateCustomDomain("", existing))
    }

    @Test
    fun `GIVEN a blank input THEN the add error is returned`() {
        assertEquals(R.string.preference_autocomplete_add_error, validateCustomDomain("   ", existing))
    }

    @Test
    fun `GIVEN inputs without a host THEN the add error is returned`() {
        listOf("https://", "www.", "http://www.").forEach {
            assertEquals(it, R.string.preference_autocomplete_add_error, validateCustomDomain(it, existing))
        }
    }

    @Test
    fun `GIVEN a saved URL THEN the duplicate error is returned`() {
        assertEquals(
            R.string.preference_autocomplete_duplicate_url_error,
            validateCustomDomain("https://www.example.com", existing),
        )
    }

    @Test
    fun `GIVEN a saved URL with surrounding spaces THEN the duplicate error is returned`() {
        assertEquals(
            R.string.preference_autocomplete_duplicate_url_error,
            validateCustomDomain(" mozilla.org ", existing),
        )
    }

    @Test
    fun `GIVEN a saved URL with a different case THEN it is valid`() {
        assertNull(validateCustomDomain("Mozilla.org", existing))
    }

    @Test
    fun `GIVEN a new URL THEN it is valid`() {
        assertNull(validateCustomDomain("firefox.com", existing))
        assertNull(validateCustomDomain("firefox.com", emptyList()))
    }
}
