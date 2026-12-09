/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.onboarding.store

import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.mockk
import kotlin.test.assertNotNull
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.Onboarding
import org.mozilla.fenix.helpers.FenixGleanTestRule

@RunWith(AndroidJUnit4::class)
class PrivacyPreferencesTelemetryMiddlewareTest {

    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    private lateinit var middleware: PrivacyPreferencesTelemetryMiddleware

    @Before
    fun setup() {
        middleware = PrivacyPreferencesTelemetryMiddleware(installSource = "installPackage")
    }

    @Test
    fun `GIVEN crash reporting enabled action WHEN middleware is invoked THEN the corresponding telemetry is sent`() {
        assertNull(Onboarding.privacyPreferencesModalCrashReportingEnabled.testGetValue())

        middleware.invoke(
            store = mockk(),
            {},
            PrivacyPreferencesAction.CrashReportingPreferenceUpdatedTo(true),
        )

        val event = Onboarding.privacyPreferencesModalCrashReportingEnabled.testGetValue()
        assertNotNull(event)
        assertEquals(1, event.size)
        val result = event.single().extra?.getValue("value").toBoolean()
        assertTrue(result)
    }

    @Test
    fun `GIVEN usage data enabled action WHEN middleware is invoked THEN the corresponding telemetry is sent`() {
        assertNull(Onboarding.privacyPreferencesModalUsageDataEnabled.testGetValue())

        middleware.invoke(
            store = mockk(),
            {},
            PrivacyPreferencesAction.UsageDataPreferenceUpdatedTo(true),
        )

        val event = Onboarding.privacyPreferencesModalUsageDataEnabled.testGetValue()
        assertNotNull(event)
        assertEquals(1, event.size)
        val result = event.single().extra?.getValue("value").toBoolean()
        assertTrue(result)
    }

    @Test
    fun `GIVEN crash reporting learn more action WHEN middleware is invoked THEN the corresponding telemetry is sent`() {
        assertNull(Onboarding.privacyPreferencesModalCrashReportingLearnMore.testGetValue())

        middleware.invoke(
            store = mockk(),
            {},
            PrivacyPreferencesAction.CrashReportingLearnMore,
        )

        val event = Onboarding.privacyPreferencesModalCrashReportingLearnMore.testGetValue()
        assertNotNull(event)
        assertEquals(1, event.size)
    }

    @Test
    fun `GIVEN usage data learn more action WHEN middleware is invoked THEN the corresponding telemetry is sent`() {
        assertNull(Onboarding.privacyPreferencesModalUsageDataLearnMore.testGetValue())

        middleware.invoke(
            store = mockk(),
            {},
            PrivacyPreferencesAction.UsageDataUserLearnMore,
        )

        val event = Onboarding.privacyPreferencesModalUsageDataLearnMore.testGetValue()
        assertNotNull(event)
        assertEquals(1, event.size)
    }
}
