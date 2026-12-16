/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class MozillaSettingsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val clickedRows = mutableListOf<String>()

    private val rows by lazy {
        listOf(
            Row(
                MozillaSettingsTestTags.ABOUT,
                testContext.getString(R.string.preference_about, testContext.getString(R.string.app_name)),
            ),
            Row(MozillaSettingsTestTags.HELP, testContext.getString(R.string.menu_help)),
            Row(MozillaSettingsTestTags.PRIVACY_NOTICE, testContext.getString(R.string.preference_privacy_notice)),
            Row(MozillaSettingsTestTags.TERMS_OF_USE, testContext.getString(R.string.menu_terms_of_use)),
            Row(MozillaSettingsTestTags.LICENSING_INFO, testContext.getString(R.string.preference_licensing_info)),
            Row(MozillaSettingsTestTags.LIBRARIES_WE_USE, testContext.getString(R.string.preference_libraries_we_use)),
            Row(MozillaSettingsTestTags.CRASH_REPORTS, testContext.getString(R.string.preference_crashes)),
        )
    }

    private fun setContent() {
        composeTestRule.setContent {
            FocusTheme {
                MozillaSettingsScreen(
                    onAboutClick = { clickedRows.add(MozillaSettingsTestTags.ABOUT) },
                    onHelpClick = { clickedRows.add(MozillaSettingsTestTags.HELP) },
                    onPrivacyNoticeClick = { clickedRows.add(MozillaSettingsTestTags.PRIVACY_NOTICE) },
                    onTermsOfUseClick = { clickedRows.add(MozillaSettingsTestTags.TERMS_OF_USE) },
                    onLicensingInfoClick = { clickedRows.add(MozillaSettingsTestTags.LICENSING_INFO) },
                    onLibrariesWeUseClick = { clickedRows.add(MozillaSettingsTestTags.LIBRARIES_WE_USE) },
                    onCrashReportsClick = { clickedRows.add(MozillaSettingsTestTags.CRASH_REPORTS) },
                )
            }
        }
    }

    @Test
    fun `WHEN the screen is shown THEN each row shows its title`() {
        setContent()

        rows.forEach {
            composeTestRule.onNodeWithTag(it.tag).performScrollTo().assertIsDisplayed().assert(hasText(it.title))
        }
    }

    @Test
    fun `WHEN the screen is shown THEN the about row title contains the app name`() {
        setContent()

        composeTestRule
            .onNodeWithTag(MozillaSettingsTestTags.ABOUT)
            .assert(hasText(testContext.getString(R.string.app_name), substring = true))
    }

    @Test
    fun `WHEN each row is clicked THEN its callback is invoked in order`() {
        setContent()

        rows.forEach { composeTestRule.onNodeWithTag(it.tag).performScrollTo().performClick() }

        assertEquals(rows.map { it.tag }, clickedRows)
    }

    private data class Row(val tag: String, val title: String)
}
