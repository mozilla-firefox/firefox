/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.permissions

import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import mozilla.components.support.test.mock
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.doReturn
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.settings.permissions.permissionoptions.SitePermission
import org.mozilla.focus.settings.permissions.permissionoptions.SitePermissionOptionsStorage
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class SitePermissionsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val clickedPermissions = mutableListOf<SitePermission>()

    private val state =
        SitePermissionsUiState(
            autoplaySummary = "Block audio only",
            cameraSummary = "Blocked by Android",
            locationSummary = "Blocked",
            microphoneSummary = "Ask to allow",
            notificationSummary = "Blocked",
            mediaKeySystemAccessSummary = "Allowed",
        )

    private val rows =
        listOf(
            Row(SitePermission.AUTOPLAY, SitePermissionsTestTags.AUTOPLAY, R.string.preference_autoplay),
            Row(SitePermission.CAMERA, SitePermissionsTestTags.CAMERA, R.string.preference_phone_feature_camera),
            Row(SitePermission.LOCATION, SitePermissionsTestTags.LOCATION, R.string.preference_phone_feature_location),
            Row(
                SitePermission.MICROPHONE,
                SitePermissionsTestTags.MICROPHONE,
                R.string.preference_phone_feature_microphone,
            ),
            Row(
                SitePermission.NOTIFICATION,
                SitePermissionsTestTags.NOTIFICATION,
                R.string.preference_phone_feature_notification,
            ),
            Row(
                SitePermission.MEDIA_KEY_SYSTEM_ACCESS,
                SitePermissionsTestTags.MEDIA_KEY_SYSTEM_ACCESS,
                R.string.preference_phone_feature_media_key_system_access,
            ),
        )

    private fun setContent() {
        composeTestRule.setContent {
            FocusTheme {
                SitePermissionsScreen(
                    state = state,
                    onSitePermissionClick = { clickedPermissions.add(it) },
                )
            }
        }
    }

    @Test
    fun `WHEN the screen is shown THEN all permission titles are displayed`() {
        setContent()

        rows.forEach {
            composeTestRule.onNodeWithText(testContext.getString(it.titleRes)).performScrollTo().assertIsDisplayed()
        }
    }

    @Test
    fun `WHEN the screen is shown THEN each row shows its title and selected option`() {
        setContent()

        val summaries =
            listOf(
                state.autoplaySummary,
                state.cameraSummary,
                state.locationSummary,
                state.microphoneSummary,
                state.notificationSummary,
                state.mediaKeySystemAccessSummary,
            )
        rows.forEachIndexed { index, row ->
            composeTestRule
                .onNodeWithTag(row.tag)
                .performScrollTo()
                .assertIsDisplayed()
                .assert(hasText(testContext.getString(row.titleRes)))
                .assert(hasText(summaries[index]))
        }
    }

    @Test
    fun `WHEN each row is clicked THEN its site permission is passed to the callback in order`() {
        setContent()

        rows.forEach { composeTestRule.onNodeWithTag(it.tag).performScrollTo().performClick() }

        assertEquals(rows.map { it.permission }, clickedPermissions)
    }

    @Test
    fun `GIVEN a storage WHEN building the UI state THEN each summary is the selected option label`() {
        val storage: SitePermissionOptionsStorage = mock()
        SitePermission.entries.forEach { permission ->
            doReturn("label ${permission.name}").`when`(storage).getSitePermissionOptionSelectedLabel(permission)
        }

        assertEquals(
            SitePermissionsUiState(
                autoplaySummary = "label AUTOPLAY",
                cameraSummary = "label CAMERA",
                locationSummary = "label LOCATION",
                microphoneSummary = "label MICROPHONE",
                notificationSummary = "label NOTIFICATION",
                mediaKeySystemAccessSummary = "label MEDIA_KEY_SYSTEM_ACCESS",
            ),
            storage.toSitePermissionsUiState(),
        )
    }

    @Test
    fun `GIVEN camera permission is not granted by Android WHEN building the UI state THEN camera shows blocked by Android`() {
        val uiState = SitePermissionOptionsStorage(testContext).toSitePermissionsUiState()

        assertEquals(testContext.getString(R.string.phone_feature_blocked_by_android), uiState.cameraSummary)
    }

    private data class Row(val permission: SitePermission, val tag: String, val titleRes: Int)
}
