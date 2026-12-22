/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.logo

import androidx.annotation.VisibleForTesting
import androidx.navigation.NavController
import org.mozilla.fenix.GleanMetrics.TrackingProtection
import org.mozilla.fenix.R
import org.mozilla.fenix.ext.nav
import org.mozilla.fenix.home.HomeFragmentDirections
import org.mozilla.fenix.utils.Settings

@VisibleForTesting internal const val HOME_TELEMETRY_SOURCE = "home"

/**
 * Home content controller for handling interactions with the tracking protections pill.
 *
 * @param navController [NavController] used for navigation.
 * @param currentSessionId Optional id of a session to observe for tracker related updates
 * @param settings [Settings] used to persist user preferences.
 */
class TrackingProtectionController(
    private val navController: NavController,
    private val currentSessionId: String?,
    private val settings: Settings,
) {
    /** Handle the tracking protections pill being clicked. */
    fun handleProtectionStatusPillClicked() {
        TrackingProtection.privacyReportTapped.record(
            TrackingProtection.PrivacyReportTappedExtra(HOME_TELEMETRY_SOURCE)
        )
        navController.nav(
            R.id.homeFragment,
            HomeFragmentDirections.actionHomeFragmentToGlobalProtectionsDashboard(currentSessionId),
        )
    }

    /** Handle the user removing the tracking protections pill from the homepage. */
    fun handleProtectionStatusPillRemoved() {
        settings.showPrivacyReportFeature = false
        TrackingProtection.privacyReportRemoved.record(
            TrackingProtection.PrivacyReportRemovedExtra(HOME_TELEMETRY_SOURCE)
        )
    }
}
