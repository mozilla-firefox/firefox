/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.autofill.ui

import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.mockk
import mozilla.components.concept.storage.Address
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R

@RunWith(AndroidJUnit4::class)
class AutofillSettingsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val dispatchedActions = mutableListOf<AutofillSettingsAction>()

    @Test
    fun `GIVEN no saved addresses WHEN add address is clicked THEN the add address action is dispatched`() {
        setContent()

        composeTestRule.onNodeWithText(testContext.getString(R.string.preferences_addresses_add_address)).performClick()

        assertEquals(listOf(AddAddressClicked), dispatchedActions)
    }

    @Test
    fun `GIVEN saved addresses WHEN manage addresses is clicked THEN the manage addresses action is dispatched`() {
        setContent(AutofillSettingsState.default.copy(addresses = listOf(mockk<Address>())))

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_addresses_manage_addresses))
            .performScrollTo()
            .performClick()

        assertEquals(listOf(ManageAddressesClicked), dispatchedActions)
    }

    private fun setContent(initialState: AutofillSettingsState = AutofillSettingsState.default) {
        val store =
            AutofillSettingsStore(
                initialState = initialState,
                middleware =
                    listOf { _, next, action ->
                        dispatchedActions.add(action)
                        next(action)
                    },
            )

        composeTestRule.setContent {
            AutofillSettingsScreen(
                buildStore = { store },
                accountManager = null,
                isAddressSyncEnabled = true,
            )
        }
        composeTestRule.waitForIdle()
        dispatchedActions.clear()
    }
}
