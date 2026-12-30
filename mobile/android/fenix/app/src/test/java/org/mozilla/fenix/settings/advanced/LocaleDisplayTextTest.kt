/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.advanced

import java.util.Locale
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class LocaleDisplayTextTest {

    private val selectedLocale = Locale.Builder().setLanguage("en").setRegion("GB").build()
    private val otherLocale = Locale.Builder().setLanguage("fr").setRegion("FR").build()
    private lateinit var originalDefault: Locale

    @Before
    fun setup() {
        originalDefault = Locale.getDefault()
        Locale.setDefault(Locale.US)
    }

    @After
    fun teardown() {
        Locale.setDefault(originalDefault)
    }

    @Test
    fun `GIVEN a regular locale WHEN getting its display text THEN the title is the endonym and the subtitle the exonym`() {
        val displayText = Locale.FRANCE.toLocaleDisplayText()

        assertEquals("Français (France)", displayText.title)
        assertEquals("French (France)", displayText.subtitle)
    }

    // Note that after we can run tests on SDK 30 the result of the locale.getDisplayName(locale) could differ and this
    // test will fail
    @Test
    fun `GIVEN a locale is not properly identified in Android WHEN getting its display text THEN the title and subtitle are set from locale maps`() {
        val displayText = Locale.forLanguageTag("kmr").toLocaleDisplayText()

        assertEquals("Kurmancî", displayText.title)
        assertEquals("Kurmanji Kurdish", displayText.subtitle)
    }

    @Test
    fun `GIVEN a locale is not properly identified in Android and it is not mapped WHEN getting its display text THEN the text is the capitalised code`() {
        val displayText = Locale.forLanguageTag("yyy").toLocaleDisplayText()

        assertEquals("Yyy", displayText.title)
        assertEquals("Yyy", displayText.subtitle)
    }

    @Test
    fun `GIVEN zh-CN WHEN getting its display text THEN the simplified script names are used`() {
        val displayText = Locale.forLanguageTag("zh-CN").toLocaleDisplayText()
        val scriptLocale = Locale.forLanguageTag("zh-Hans")

        assertEquals(scriptLocale.getDisplayName(Locale.SIMPLIFIED_CHINESE), displayText.title)
        assertEquals("Chinese (Simplified)", displayText.subtitle)
    }

    @Test
    fun `GIVEN zh-TW WHEN getting its display text THEN the traditional script names are used`() {
        val displayText = Locale.forLanguageTag("zh-TW").toLocaleDisplayText()
        val scriptLocale = Locale.forLanguageTag("zh-Hant")

        assertEquals(scriptLocale.getDisplayName(Locale.TRADITIONAL_CHINESE), displayText.title)
        assertEquals("Chinese (Traditional)", displayText.subtitle)
    }

    @Test
    fun `GIVEN a system locale WHEN getting its subtitle THEN it is shown in its own language`() {
        assertEquals("Français (France)", Locale.FRANCE.toSystemLocaleSubtitle())
    }

    @Test
    fun `GIVEN a system locale with a Chinese script WHEN getting its subtitle THEN the script name is used`() {
        assertEquals("Chinese (Simplified)", Locale.forLanguageTag("zh-Hans-CN").toSystemLocaleSubtitle())
        assertEquals("Chinese (Traditional)", Locale.forLanguageTag("zh-Hant-TW").toSystemLocaleSubtitle())
    }

    @Test
    fun `GIVEN another locale is selected WHEN checking if a locale is selected THEN it is never selected`() {
        listOf(true, false).forEach { isSystemDefaultSelected ->
            listOf(true, false).forEach { isDefault ->
                assertFalse(
                    isLocaleSelected(
                        locale = otherLocale,
                        selectedLocale = selectedLocale,
                        isDefault = isDefault,
                        isSystemDefaultSelected = isSystemDefaultSelected,
                    )
                )
            }
        }
    }

    @Test
    fun `GIVEN the system default is selected WHEN checking if a locale is selected THEN only the default entry is selected`() {
        assertTrue(isLocaleSelected(selectedLocale, selectedLocale, isDefault = true, isSystemDefaultSelected = true))
        assertFalse(isLocaleSelected(selectedLocale, selectedLocale, isDefault = false, isSystemDefaultSelected = true))
    }

    @Test
    fun `GIVEN the system default is not selected WHEN checking if a locale is selected THEN only the locale entry is selected`() {
        assertFalse(isLocaleSelected(selectedLocale, selectedLocale, isDefault = true, isSystemDefaultSelected = false))
        assertTrue(isLocaleSelected(selectedLocale, selectedLocale, isDefault = false, isSystemDefaultSelected = false))
    }
}
