/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import androidx.core.graphics.createBitmap
import mozilla.components.feature.search.ext.createSearchEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class ManualAddSearchEngineValidationTest {

    private val existingEngines =
        listOf(
            createSearchEngine(
                name = "Google",
                url = "https://www.google.com/search?q={searchTerms}",
                icon = createBitmap(1, 1),
            )
        )

    @Test
    fun `empty engine name is invalid`() {
        assertEquals(R.string.search_add_error_empty_name, validateEngineName("", existingEngines))
    }

    @Test
    fun `engine name of an installed engine is invalid ignoring case`() {
        assertEquals(R.string.search_add_error_duplicate_name, validateEngineName("Google", existingEngines))
        assertEquals(R.string.search_add_error_duplicate_name, validateEngineName("gOOGLE", existingEngines))
    }

    @Test
    fun `new engine name is valid`() {
        assertNull(validateEngineName("Example", existingEngines))
        assertNull(validateEngineName("Example", emptyList()))
    }

    @Test
    fun `empty search query is invalid`() {
        assertEquals(R.string.search_add_error_empty_search, validateSearchQuery(""))
    }

    @Test
    fun `search query without a placeholder or with a non http scheme is invalid`() {
        assertEquals(R.string.search_add_error_format, validateSearchQuery("https://example.com/search?q="))
        assertEquals(R.string.search_add_error_format, validateSearchQuery("ftp://example.com/search?q=%s"))
    }

    @Test
    fun `search query with a placeholder is valid`() {
        assertNull(validateSearchQuery("https://example.com/search?q=%s"))
        assertNull(validateSearchQuery("example.com/search/?q=%s"))
    }
}
