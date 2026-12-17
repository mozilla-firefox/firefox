/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.advanced

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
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
class AdvancedSettingsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val remoteDebuggingChanges = mutableListOf<Boolean>()
    private val openLinksInAppsChanges = mutableListOf<Boolean>()
    private val leakCanaryChanges = mutableListOf<Boolean>()
    private var secretSettingsClicks = 0

    private fun setContent(state: AdvancedSettingsUiState) {
        composeTestRule.setContent {
            FocusTheme {
                AdvancedSettingsScreen(
                    state = state,
                    onRemoteDebuggingChange = { remoteDebuggingChanges.add(it) },
                    onOpenLinksInAppsChange = { openLinksInAppsChanges.add(it) },
                    onLeakCanaryChange = { leakCanaryChanges.add(it) },
                    onSecretSettingsClick = { secretSettingsClicks++ },
                )
            }
        }
    }

    private val allOff =
        AdvancedSettingsUiState(
            remoteDebuggingEnabled = false,
            openLinksInExternalApp = false,
            leakCanaryEnabled = false,
            showLeakCanary = true,
            showSecretSettings = true,
        )

    private val allOn =
        allOff.copy(
            remoteDebuggingEnabled = true,
            openLinksInExternalApp = true,
            leakCanaryEnabled = true,
        )

    @Test
    fun `WHEN the screen is shown THEN the header and all preference titles are displayed`() {
        setContent(allOff)

        listOf(
                R.string.preference_advanced_summary,
                R.string.preference_remote_debugging,
                R.string.preferences_open_links_in_apps,
                R.string.preference_leakcanary,
                R.string.preference_secret_settings,
            )
            .forEach { composeTestRule.onNodeWithText(testContext.getString(it)).assertIsDisplayed() }
    }

    @Test
    fun `WHEN the screen is shown THEN the section header is a heading`() {
        setContent(allOff)

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preference_advanced_summary))
            .assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
    }

    @Test
    fun `GIVEN LeakCanary and secret settings are hidden THEN their preferences are not shown`() {
        setContent(allOff.copy(showLeakCanary = false, showSecretSettings = false))

        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.LEAKCANARY).assertDoesNotExist()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.SECRET_SETTINGS).assertDoesNotExist()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.REMOTE_DEBUGGING).assertIsDisplayed()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.OPEN_LINKS_IN_APPS).assertIsDisplayed()
    }

    @Test
    fun `GIVEN all options are disabled THEN all switches are off`() {
        setContent(allOff)

        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.REMOTE_DEBUGGING).assertIsOff()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.OPEN_LINKS_IN_APPS).assertIsOff()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.LEAKCANARY).assertIsOff()
    }

    @Test
    fun `GIVEN all options are enabled THEN all switches are on`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.REMOTE_DEBUGGING).assertIsOn()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.OPEN_LINKS_IN_APPS).assertIsOn()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.LEAKCANARY).assertIsOn()
    }

    @Test
    fun `GIVEN only open links in apps is enabled THEN only its switch is on`() {
        setContent(allOff.copy(openLinksInExternalApp = true))

        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.OPEN_LINKS_IN_APPS).assertIsOn()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.REMOTE_DEBUGGING).assertIsOff()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.LEAKCANARY).assertIsOff()
    }

    @Test
    fun `WHEN switches that are off are clicked THEN their callbacks are invoked with true`() {
        setContent(allOff)

        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.REMOTE_DEBUGGING).performClick()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.OPEN_LINKS_IN_APPS).performClick()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.LEAKCANARY).performClick()

        assertEquals(listOf(true), remoteDebuggingChanges)
        assertEquals(listOf(true), openLinksInAppsChanges)
        assertEquals(listOf(true), leakCanaryChanges)
    }

    @Test
    fun `WHEN switches that are on are clicked THEN their callbacks are invoked with false`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.REMOTE_DEBUGGING).performClick()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.OPEN_LINKS_IN_APPS).performClick()
        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.LEAKCANARY).performClick()

        assertEquals(listOf(false), remoteDebuggingChanges)
        assertEquals(listOf(false), openLinksInAppsChanges)
        assertEquals(listOf(false), leakCanaryChanges)
    }

    @Test
    fun `WHEN the secret settings preference is clicked THEN its callback is invoked`() {
        setContent(allOff)

        composeTestRule.onNodeWithTag(AdvancedSettingsTestTags.SECRET_SETTINGS).performClick()

        assertEquals(1, secretSettingsClicks)
    }
}
