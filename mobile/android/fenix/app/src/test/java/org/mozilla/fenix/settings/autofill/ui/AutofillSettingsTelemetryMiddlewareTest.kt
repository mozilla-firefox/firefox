/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.autofill.ui

import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.CreditCards
import org.mozilla.fenix.helpers.FenixGleanTestRule

@RunWith(AndroidJUnit4::class)
class AutofillSettingsTelemetryMiddlewareTest {

    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    @Test
    fun `WHEN the save security codes switch is toggled THEN the settings save cvv toggle changed event is recorded with the new state`() {
        val store = buildStore()

        store.dispatch(ChangeSaveSecurityCodesPreference(false))
        store.dispatch(ChangeSaveSecurityCodesPreference(true))

        assertEquals(
            listOf("false", "true"),
            CreditCards.settingsSaveCvvToggleChanged.testGetValue()!!.map { it.extra?.get("enabled") },
        )
    }

    @Test
    fun `WHEN save and fill payment methods is turned off THEN no settings save cvv toggle changed event is recorded`() {
        val store = buildStore()

        store.dispatch(ChangeCardSaveFillPreference(false))

        assertNull(CreditCards.settingsSaveCvvToggleChanged.testGetValue())
    }

    private fun buildStore() =
        AutofillSettingsStore(
            initialState = AutofillSettingsState.default,
            middleware = listOf(AutofillSettingsTelemetryMiddleware()),
        )
}
