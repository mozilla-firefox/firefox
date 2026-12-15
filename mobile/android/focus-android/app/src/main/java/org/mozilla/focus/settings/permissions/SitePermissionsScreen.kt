/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.permissions

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.tooling.preview.Preview
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.settings.permissions.permissionoptions.SitePermission
import org.mozilla.focus.settings.permissions.permissionoptions.SitePermissionOptionsStorage
import org.mozilla.focus.ui.preferences.TrailingIconPreference
import org.mozilla.focus.ui.theme.FocusTheme

/**
 * State of the site permissions screen.
 *
 * @property autoplaySummary Label of the selected autoplay option.
 * @property cameraSummary Label of the selected camera option.
 * @property locationSummary Label of the selected location option.
 * @property microphoneSummary Label of the selected microphone option.
 * @property notificationSummary Label of the selected notification option.
 * @property mediaKeySystemAccessSummary Label of the selected DRM-controlled content option.
 */
@Immutable
data class SitePermissionsUiState(
    val autoplaySummary: String,
    val cameraSummary: String,
    val locationSummary: String,
    val microphoneSummary: String,
    val notificationSummary: String,
    val mediaKeySystemAccessSummary: String,
)

/** Test tags of the site permissions screen. */
object SitePermissionsTestTags {
    const val AUTOPLAY = "site_permissions_autoplay"
    const val CAMERA = "site_permissions_camera"
    const val LOCATION = "site_permissions_location"
    const val MICROPHONE = "site_permissions_microphone"
    const val NOTIFICATION = "site_permissions_notification"
    const val MEDIA_KEY_SYSTEM_ACCESS = "site_permissions_media_key_system_access"
}

/** Builds the [SitePermissionsUiState] from the options currently selected in this storage. */
internal fun SitePermissionOptionsStorage.toSitePermissionsUiState() =
    SitePermissionsUiState(
        autoplaySummary = getSitePermissionOptionSelectedLabel(SitePermission.AUTOPLAY),
        cameraSummary = getSitePermissionOptionSelectedLabel(SitePermission.CAMERA),
        locationSummary = getSitePermissionOptionSelectedLabel(SitePermission.LOCATION),
        microphoneSummary = getSitePermissionOptionSelectedLabel(SitePermission.MICROPHONE),
        notificationSummary = getSitePermissionOptionSelectedLabel(SitePermission.NOTIFICATION),
        mediaKeySystemAccessSummary = getSitePermissionOptionSelectedLabel(SitePermission.MEDIA_KEY_SYSTEM_ACCESS),
    )

/**
 * Site permissions screen listing each permission with its selected option.
 *
 * @param state The [SitePermissionsUiState] to display.
 * @param onSitePermissionClick Invoked with the [SitePermission] whose row was clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun SitePermissionsScreen(
    state: SitePermissionsUiState,
    onSitePermissionClick: (SitePermission) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier.fillMaxSize().verticalScroll(rememberScrollState()).semantics { testTagsAsResourceId = true }
    ) {
        TrailingIconPreference(
            title = stringResource(R.string.preference_autoplay),
            summary = state.autoplaySummary,
            iconRes = iconsR.drawable.mozac_ic_autoplay_24,
            onClick = { onSitePermissionClick(SitePermission.AUTOPLAY) },
            modifier = Modifier.testTag(SitePermissionsTestTags.AUTOPLAY),
        )
        TrailingIconPreference(
            title = stringResource(R.string.preference_phone_feature_camera),
            summary = state.cameraSummary,
            iconRes = iconsR.drawable.mozac_ic_camera_24,
            onClick = { onSitePermissionClick(SitePermission.CAMERA) },
            modifier = Modifier.testTag(SitePermissionsTestTags.CAMERA),
        )
        TrailingIconPreference(
            title = stringResource(R.string.preference_phone_feature_location),
            summary = state.locationSummary,
            iconRes = iconsR.drawable.mozac_ic_location_24,
            onClick = { onSitePermissionClick(SitePermission.LOCATION) },
            modifier = Modifier.testTag(SitePermissionsTestTags.LOCATION),
        )
        TrailingIconPreference(
            title = stringResource(R.string.preference_phone_feature_microphone),
            summary = state.microphoneSummary,
            iconRes = iconsR.drawable.mozac_ic_microphone_24,
            onClick = { onSitePermissionClick(SitePermission.MICROPHONE) },
            modifier = Modifier.testTag(SitePermissionsTestTags.MICROPHONE),
        )
        TrailingIconPreference(
            title = stringResource(R.string.preference_phone_feature_notification),
            summary = state.notificationSummary,
            iconRes = iconsR.drawable.mozac_ic_notification_24,
            onClick = { onSitePermissionClick(SitePermission.NOTIFICATION) },
            modifier = Modifier.testTag(SitePermissionsTestTags.NOTIFICATION),
        )
        TrailingIconPreference(
            title = stringResource(R.string.preference_phone_feature_media_key_system_access),
            summary = state.mediaKeySystemAccessSummary,
            iconRes = iconsR.drawable.mozac_ic_link_24,
            onClick = { onSitePermissionClick(SitePermission.MEDIA_KEY_SYSTEM_ACCESS) },
            modifier = Modifier.testTag(SitePermissionsTestTags.MEDIA_KEY_SYSTEM_ACCESS),
        )
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun SitePermissionsScreenPreviewLight() {
    FocusTheme {
        SitePermissionsScreenSample()
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun SitePermissionsScreenPreviewDark() {
    FocusTheme {
        SitePermissionsScreenSample()
    }
}

@Composable
private fun SitePermissionsScreenSample() {
    SitePermissionsScreen(
        state =
            SitePermissionsUiState(
                autoplaySummary = stringResource(R.string.preference_block_autoplay_audio_only),
                cameraSummary = stringResource(R.string.phone_feature_blocked_by_android),
                locationSummary = stringResource(R.string.phone_feature_blocked_by_android),
                microphoneSummary = stringResource(R.string.phone_feature_blocked_by_android),
                notificationSummary = stringResource(R.string.preference_option_phone_feature_ask_to_allow),
                mediaKeySystemAccessSummary = stringResource(R.string.preference_option_phone_feature_ask_to_allow),
            ),
        onSitePermissionClick = {},
        modifier = Modifier.background(colorResource(R.color.settings_background)),
    )
}
