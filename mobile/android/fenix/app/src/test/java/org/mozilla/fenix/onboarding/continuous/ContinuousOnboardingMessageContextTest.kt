/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.onboarding.continuous

import java.time.Instant
import java.time.ZoneId
import mozilla.components.ExperimentalAndroidComponentsApi
import mozilla.components.concept.engine.ipprotection.CurrentAuthProvider
import mozilla.components.concept.engine.ipprotection.ServiceState
import mozilla.components.feature.ipprotection.store.state.EligibilityStatus
import mozilla.components.feature.ipprotection.store.state.IPProtectionState
import org.junit.Assert.assertEquals
import org.junit.Test

@OptIn(ExperimentalAndroidComponentsApi::class)
class ContinuousOnboardingMessageContextTest {
    @Test
    fun `WHEN creating the context THEN the facts are nested under continuous_onboarding`() {
        val context =
            IPProtectionState(eligibilityStatus = EligibilityStatus.Eligible)
                .toContinuousOnboardingMessageContext(
                    enabled = true,
                    // 08:00 on the 1st and 22:45 on the 2nd in Tokyo, both on the 1st in UTC.
                    lastStageCompletedTimestamp = Instant.parse("2025-12-31T23:00:00Z").toEpochMilli(),
                    now = Instant.parse("2026-01-02T13:45:00Z"),
                    zoneId = ZoneId.of("Asia/Tokyo"),
                    defaultBrowserRoleRequestable = false,
                    notificationPermissionRequestable = true,
                    ipProtectionPromptAllowed = false,
                )

        assertEquals(
            mapOf(
                "continuous_onboarding" to
                    mapOf(
                        "enabled" to true,
                        "local_days_since_last_stage_completed" to 1L,
                        "default_browser_role_requestable" to false,
                        "notification_permission_requestable" to true,
                        "vpn_eligible" to true,
                        "vpn_ineligible" to false,
                        "vpn_prompt_allowed" to false,
                    )
            ),
            context,
        )
    }

    @Test
    fun `GIVEN eligibility is unknown THEN the user is neither eligible nor ineligible`() {
        assertEquals(false to false, vpnEligibility(IPProtectionState()))
    }

    @Test
    fun `GIVEN the user is ineligible or in an unsupported region THEN the user is ineligible`() {
        listOf(EligibilityStatus.Ineligible, EligibilityStatus.UnsupportedRegion).forEach {
            assertEquals(false to true, vpnEligibility(IPProtectionState(eligibilityStatus = it)))
        }
    }

    @Test
    fun `GIVEN the service is unavailable THEN the user is ineligible once the auth provider is known`() {
        val unavailable =
            IPProtectionState(eligibilityStatus = EligibilityStatus.Eligible, serviceStatus = ServiceState.Unavailable)

        assertEquals(true to false, vpnEligibility(unavailable))
        assertEquals(true to true, vpnEligibility(unavailable.copy(currentAuthProvider = CurrentAuthProvider.Fxa)))
    }

    @Test
    fun `WHEN the date changes locally THEN a local day has passed, however little time that took`() {
        val tokyo = ZoneId.of("Asia/Tokyo")
        // 23:50 in Tokyo.
        val lastStageCompleted = Instant.parse("2026-01-02T14:50:00Z").toEpochMilli()

        // 23:59 the same day, and 00:01 the next.
        assertEquals(0L, localDaysSince(lastStageCompleted, Instant.parse("2026-01-02T14:59:00Z"), tokyo))
        assertEquals(1L, localDaysSince(lastStageCompleted, Instant.parse("2026-01-02T15:01:00Z"), tokyo))
    }

    @Test
    fun `WHEN the date changes in UTC but not locally THEN no local day has passed`() {
        val tokyo = ZoneId.of("Asia/Tokyo")
        // 08:00 in Tokyo, an hour before midnight UTC.
        val lastStageCompleted = Instant.parse("2026-01-01T23:00:00Z").toEpochMilli()

        // 09:30 and 23:30 in Tokyo, on the next UTC day.
        assertEquals(0L, localDaysSince(lastStageCompleted, Instant.parse("2026-01-02T00:30:00Z"), tokyo))
        assertEquals(0L, localDaysSince(lastStageCompleted, Instant.parse("2026-01-02T14:30:00Z"), tokyo))
        // 00:30 in Tokyo the next day, still the same UTC day.
        assertEquals(1L, localDaysSince(lastStageCompleted, Instant.parse("2026-01-02T15:30:00Z"), tokyo))
    }

    @Test
    fun `GIVEN a time zone half an hour from UTC THEN local days are still exact`() {
        val kolkata = ZoneId.of("Asia/Kolkata")
        // 23:40 in Kolkata.
        val lastStageCompleted = Instant.parse("2026-01-02T18:10:00Z").toEpochMilli()

        // 23:59 the same day, and 00:01 the next, in the same UTC hour.
        assertEquals(0L, localDaysSince(lastStageCompleted, Instant.parse("2026-01-02T18:29:00Z"), kolkata))
        assertEquals(1L, localDaysSince(lastStageCompleted, Instant.parse("2026-01-02T18:31:00Z"), kolkata))
        assertEquals(2L, localDaysSince(lastStageCompleted, Instant.parse("2026-01-03T18:31:00Z"), kolkata))
    }

    @Test
    fun `GIVEN no stage was completed THEN the number of days is negative so that no stage is due`() {
        assertEquals(-1L, localDaysSince(-1L, Instant.parse("2026-01-02T13:45:00Z"), ZoneId.of("Asia/Tokyo")))
    }

    private fun vpnEligibility(state: IPProtectionState): Pair<Any?, Any?> {
        val context =
            state
                .toContinuousOnboardingMessageContext(
                    enabled = true,
                    lastStageCompletedTimestamp = -1L,
                    now = Instant.parse("2026-01-02T13:45:00Z"),
                    zoneId = ZoneId.of("Asia/Tokyo"),
                    defaultBrowserRoleRequestable = true,
                    notificationPermissionRequestable = true,
                    ipProtectionPromptAllowed = true,
                )["continuous_onboarding"]
                as Map<*, *>
        return context["vpn_eligible"] to context["vpn_ineligible"]
    }
}
