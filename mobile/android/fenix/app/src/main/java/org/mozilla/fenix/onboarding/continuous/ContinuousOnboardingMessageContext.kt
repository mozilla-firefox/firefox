/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.onboarding.continuous

import java.time.Instant
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import mozilla.components.ExperimentalAndroidComponentsApi
import mozilla.components.concept.engine.ipprotection.CurrentAuthProvider
import mozilla.components.concept.engine.ipprotection.ServiceState
import mozilla.components.feature.ipprotection.store.state.EligibilityStatus
import mozilla.components.feature.ipprotection.store.state.IPProtectionState
import mozilla.components.feature.ipprotection.store.state.isEligible

/**
 * Current continuous onboarding facts exposed under Nimbus's `triggerContext`.
 *
 * @param enabled Whether continuous onboarding is enabled.
 * @param lastStageCompletedTimestamp When the last stage was completed, or -1 if none was.
 * @param now The current time.
 * @param zoneId The time zone the stages' local days are counted in.
 * @param defaultBrowserRoleRequestable Whether the default browser role can be requested.
 * @param notificationPermissionRequestable Whether the notification permission can be requested.
 * @param ipProtectionPromptAllowed Whether the IP Protection prompt is allowed to appear.
 */
internal fun IPProtectionState.toContinuousOnboardingMessageContext(
    enabled: Boolean,
    lastStageCompletedTimestamp: Long,
    now: Instant,
    zoneId: ZoneId,
    defaultBrowserRoleRequestable: Boolean,
    notificationPermissionRequestable: Boolean,
    ipProtectionPromptAllowed: Boolean,
): Map<String, Any?> =
    mapOf(
        "continuous_onboarding" to
            mapOf(
                "enabled" to enabled,
                "local_days_since_last_stage_completed" to localDaysSince(lastStageCompletedTimestamp, now, zoneId),
                "default_browser_role_requestable" to defaultBrowserRoleRequestable,
                "notification_permission_requestable" to notificationPermissionRequestable,
                "vpn_eligible" to isEligible,
                "vpn_ineligible" to isIneligible(),
                "vpn_prompt_allowed" to ipProtectionPromptAllowed,
            )
    )

/**
 * Returns the number of local calendar days in [zoneId] from [timestamp] to [now], as `ContinuousOnboardingFeature`
 * counts them: 1 from any time on Monday to any time on Tuesday. Returns -1 if [timestamp] is not set.
 *
 * Nimbus can't count these: it counts events in buckets of UTC days and UTC hours.
 */
internal fun localDaysSince(timestamp: Long, now: Instant, zoneId: ZoneId): Long {
    if (timestamp == -1L) return -1L
    val then = Instant.ofEpochMilli(timestamp).atZone(zoneId).toLocalDate()
    return ChronoUnit.DAYS.between(then, now.atZone(zoneId).toLocalDate())
}

/** Mirrors `IPProtectionOnboardingPrompt`: the user can't use IP Protection, and won't be able to. */
@OptIn(ExperimentalAndroidComponentsApi::class)
private fun IPProtectionState.isIneligible() =
    eligibilityStatus == EligibilityStatus.Ineligible ||
        eligibilityStatus == EligibilityStatus.UnsupportedRegion ||
        (serviceStatus == ServiceState.Unavailable && currentAuthProvider != CurrentAuthProvider.Unknown)
