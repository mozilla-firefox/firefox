/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.autofill.ui

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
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

    @Test
    fun `GIVEN the address feature is enabled WHEN the screen is displayed THEN the autofill title, addresses and payment methods sections are shown`() {
        setContent(isAddressFeatureEnabled = true)

        composeTestRule.onNodeWithText(testContext.getString(R.string.preferences_autofill)).assertIsDisplayed()
        composeTestRule.onNodeWithText(testContext.getString(R.string.preferences_addresses)).assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_addresses_save_and_autofill_addresses_2))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_2))
            .performScrollTo()
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_save_and_autofill_cards_2))
            .performScrollTo()
            .assertIsDisplayed()
    }

    @Test
    fun `GIVEN the address feature is disabled WHEN the screen is displayed THEN only the payment methods settings are shown`() {
        setContent(isAddressFeatureEnabled = false)

        composeTestRule.onNodeWithText(testContext.getString(R.string.preferences_autofill)).assertDoesNotExist()
        composeTestRule.onNodeWithText(testContext.getString(R.string.preferences_addresses)).assertDoesNotExist()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_addresses_save_and_autofill_addresses_2))
            .assertDoesNotExist()
        composeTestRule
            .onAllNodesWithText(testContext.getString(R.string.preferences_credit_cards_2))
            .assertCountEquals(1)
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_save_and_autofill_cards_2))
            .assertIsDisplayed()
    }

    private fun setContent(
        initialState: AutofillSettingsState = AutofillSettingsState.default,
        isAddressFeatureEnabled: Boolean = true,
    ) {
        val store =
            AutofillSettingsStore(
                initialState =
                    initialState.copy(
                        isAddressFeatureEnabled = isAddressFeatureEnabled,
                        isAddressSyncEnabled = true,
                    ),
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
            )
        }
        composeTestRule.waitForIdle()
        dispatchedActions.clear()
    }
}
