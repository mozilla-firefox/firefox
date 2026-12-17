/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.address.ui.edit

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.support.test.robolectric.testContext
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.settings.address.store.AddressState
import org.mozilla.fenix.settings.address.store.AddressStore
import org.mozilla.fenix.settings.address.store.DialogState

@RunWith(AndroidJUnit4::class)
class DeleteAddressDialogTest {

    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `GIVEN the per-device Sync copy is enabled WHEN the delete dialog is shown THEN it says the address is deleted on all synced devices`() {
        setContent(isPerDeviceSyncCopyEnabled = true)

        composeTestRule
            .onNodeWithText(
                testContext.getString(
                    R.string.addresses_confirm_dialog_message_3,
                    testContext.getString(R.string.app_name),
                )
            )
            .assertIsDisplayed()
    }

    @Test
    fun `GIVEN the per-device Sync copy is disabled WHEN the delete dialog is shown THEN the old message is displayed`() {
        setContent(isPerDeviceSyncCopyEnabled = false)

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.addressess_confirm_dialog_message_2))
            .assertIsDisplayed()
    }

    private fun setContent(isPerDeviceSyncCopyEnabled: Boolean) {
        val store =
            AddressStore(
                initialState =
                    AddressState.initial(isPerDeviceSyncCopyEnabled = isPerDeviceSyncCopyEnabled)
                        .copy(deleteDialog = DialogState.Presenting),
                middleware = listOf(),
            )

        composeTestRule.setContent { DeleteAddressDialog(store) }
    }
}
