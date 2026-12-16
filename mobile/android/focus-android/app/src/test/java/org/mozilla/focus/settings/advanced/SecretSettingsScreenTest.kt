/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.advanced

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
class SecretSettingsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val nimbusPreviewChanges = mutableListOf<Boolean>()
    private val remoteServerProdChanges = mutableListOf<Boolean>()
    private val remoteSearchConfigurationChanges = mutableListOf<Boolean>()
    private val searchConfigV3Changes = mutableListOf<Boolean>()

    private fun setContent(state: SecretSettingsUiState) {
        composeTestRule.setContent {
            FocusTheme {
                SecretSettingsScreen(
                    state = state,
                    onNimbusPreviewChange = { nimbusPreviewChanges.add(it) },
                    onRemoteServerProdChange = { remoteServerProdChanges.add(it) },
                    onRemoteSearchConfigurationChange = { remoteSearchConfigurationChanges.add(it) },
                    onSearchConfigV3Change = { searchConfigV3Changes.add(it) },
                )
            }
        }
    }

    private val allOff =
        SecretSettingsUiState(
            useNimbusPreview = false,
            useProductionRemoteSettingsServer = false,
            useRemoteSearchConfiguration = false,
            useSearchConfigV3 = false,
        )

    private val allOn =
        SecretSettingsUiState(
            useNimbusPreview = true,
            useProductionRemoteSettingsServer = true,
            useRemoteSearchConfiguration = true,
            useSearchConfigV3 = true,
        )

    @Test
    fun `WHEN the screen is shown THEN all switch titles are displayed`() {
        setContent(allOff)

        listOf(
                R.string.preference_use_nimbus_preview,
                R.string.preferences_debug_settings_remote_settings_server,
                R.string.preferences_debug_settings_remote_search_configuration,
                R.string.preferences_debug_settings_search_config_v3,
            )
            .forEach { composeTestRule.onNodeWithText(testContext.getString(it)).assertIsDisplayed() }
    }

    @Test
    fun `GIVEN all options are disabled THEN all switches are off`() {
        setContent(allOff)

        composeTestRule.onNodeWithTag(SecretSettingsTestTags.NIMBUS_PREVIEW).assertIsOff()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.REMOTE_SERVER_PROD).assertIsOff()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.REMOTE_SEARCH_CONFIGURATION).assertIsOff()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.SEARCH_CONFIG_V3).assertIsOff()
    }

    @Test
    fun `GIVEN all options are enabled THEN all switches are on`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(SecretSettingsTestTags.NIMBUS_PREVIEW).assertIsOn()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.REMOTE_SERVER_PROD).assertIsOn()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.REMOTE_SEARCH_CONFIGURATION).assertIsOn()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.SEARCH_CONFIG_V3).assertIsOn()
    }

    @Test
    fun `GIVEN only the production server is enabled THEN only its switch is on`() {
        setContent(allOff.copy(useProductionRemoteSettingsServer = true))

        composeTestRule.onNodeWithTag(SecretSettingsTestTags.REMOTE_SERVER_PROD).assertIsOn()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.NIMBUS_PREVIEW).assertIsOff()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.REMOTE_SEARCH_CONFIGURATION).assertIsOff()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.SEARCH_CONFIG_V3).assertIsOff()
    }

    @Test
    fun `WHEN switches that are off are clicked THEN their callbacks are invoked with true`() {
        setContent(allOff)

        composeTestRule.onNodeWithTag(SecretSettingsTestTags.NIMBUS_PREVIEW).performClick()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.REMOTE_SERVER_PROD).performClick()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.REMOTE_SEARCH_CONFIGURATION).performClick()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.SEARCH_CONFIG_V3).performClick()

        assertEquals(listOf(true), nimbusPreviewChanges)
        assertEquals(listOf(true), remoteServerProdChanges)
        assertEquals(listOf(true), remoteSearchConfigurationChanges)
        assertEquals(listOf(true), searchConfigV3Changes)
    }

    @Test
    fun `WHEN switches that are on are clicked THEN their callbacks are invoked with false`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(SecretSettingsTestTags.NIMBUS_PREVIEW).performClick()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.REMOTE_SERVER_PROD).performClick()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.REMOTE_SEARCH_CONFIGURATION).performClick()
        composeTestRule.onNodeWithTag(SecretSettingsTestTags.SEARCH_CONFIG_V3).performClick()

        assertEquals(listOf(false), nimbusPreviewChanges)
        assertEquals(listOf(false), remoteServerProdChanges)
        assertEquals(listOf(false), remoteSearchConfigurationChanges)
        assertEquals(listOf(false), searchConfigV3Changes)
    }
}
