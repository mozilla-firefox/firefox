/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import androidx.annotation.StringRes
import org.mozilla.fenix.R
import org.mozilla.fenix.utils.Settings

/**
 * The categories of trackers that a [TrackingProtectionMode] can block.
 *
 * @property titleRes The string resource of the category's title.
 * @property descriptionRes The string resource describing what blocking the category does.
 */
internal enum class BlockedTrackerCategory(
    @param:StringRes val titleRes: Int,
    @param:StringRes val descriptionRes: Int,
) {
    SOCIAL_MEDIA_TRACKERS(
        titleRes = R.string.etp_social_media_trackers_title,
        descriptionRes = R.string.etp_social_media_trackers_description,
    ),
    COOKIES(
        titleRes = R.string.etp_cookies_title_2,
        descriptionRes = R.string.etp_cookies_description_2,
    ),
    CRYPTOMINERS(
        titleRes = R.string.etp_cryptominers_title,
        descriptionRes = R.string.etp_cryptominers_description,
    ),
    KNOWN_FINGERPRINTERS(
        titleRes = R.string.etp_known_fingerprinters_title,
        descriptionRes = R.string.etp_known_fingerprinters_description,
    ),
    TRACKING_CONTENT(
        titleRes = R.string.etp_tracking_content_title,
        descriptionRes = R.string.etp_tracking_content_description,
    ),
    REDIRECT_TRACKERS(
        titleRes = R.string.etp_redirect_trackers_title,
        descriptionRes = R.string.etp_redirect_trackers_description,
    ),
    SUSPECTED_FINGERPRINTERS(
        titleRes = R.string.etp_suspected_fingerprinters_title,
        descriptionRes = R.string.etp_suspected_fingerprinters_description,
    ),
}

/**
 * Returns the categories blocked by this [TrackingProtectionMode].
 *
 * @param settings The [Settings] holding the user's choices for [TrackingProtectionMode.CUSTOM].
 */
internal fun TrackingProtectionMode.blockedCategories(settings: Settings): List<BlockedTrackerCategory> =
    when (this) {
        TrackingProtectionMode.STANDARD -> BlockedTrackerCategory.entries - BlockedTrackerCategory.TRACKING_CONTENT
        TrackingProtectionMode.STRICT -> BlockedTrackerCategory.entries
        TrackingProtectionMode.CUSTOM -> BlockedTrackerCategory.entries.filter { it.isBlockedInCustomMode(settings) }
    }

private fun BlockedTrackerCategory.isBlockedInCustomMode(settings: Settings): Boolean =
    when (this) {
        BlockedTrackerCategory.SOCIAL_MEDIA_TRACKERS -> true
        BlockedTrackerCategory.COOKIES -> settings.blockCookiesInCustomTrackingProtection
        BlockedTrackerCategory.CRYPTOMINERS -> settings.blockCryptominersInCustomTrackingProtection
        BlockedTrackerCategory.KNOWN_FINGERPRINTERS -> settings.blockFingerprintersInCustomTrackingProtection
        BlockedTrackerCategory.TRACKING_CONTENT -> settings.blockTrackingContentInCustomTrackingProtection
        BlockedTrackerCategory.REDIRECT_TRACKERS -> settings.blockRedirectTrackersInCustomTrackingProtection
        BlockedTrackerCategory.SUSPECTED_FINGERPRINTERS ->
            settings.blockSuspectedFingerprintersInCustomTrackingProtection
    }
