/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.account

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.assertTrue
import mozilla.components.support.test.robolectric.testContext
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R

@RunWith(AndroidJUnit4::class)
class SignOutDialogTest {

    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `GIVEN the sign out dialog is displayed WHEN the sign out button is clicked THEN the sign out callback is invoked`() {
        var onSignOutInvoked = false

        setContent(
            onConfirmSignOut = { onSignOutInvoked = true },
            onCancel = {},
        )

        composeTestRule.onNodeWithTag(AccountSettingsTestTag.SIGN_OUT_DIALOG_CONFIRM_BUTTON).performClick()

        assertTrue(onSignOutInvoked)
    }

    @Test
    fun `GIVEN the sign out dialog is displayed WHEN the cancel button is clicked THEN the cancel callback is invoked`() {
        var onCancelInvoked = false

        setContent(
            onConfirmSignOut = {},
            onCancel = { onCancelInvoked = true },
        )

        composeTestRule.onNodeWithTag(AccountSettingsTestTag.SIGN_OUT_DIALOG_CANCEL_BUTTON).performClick()

        assertTrue(onCancelInvoked)
    }

    @Test
    fun `GIVEN the per-device Sync copy is enabled WHEN the sign out dialog is shown THEN the per-device sync message is displayed`() {
        setContent(isPerDeviceSyncCopyEnabled = true)

        composeTestRule
            .onNodeWithText(
                testContext.getString(
                    R.string.sign_out_dialog_message_2,
                    testContext.getString(R.string.app_name),
                )
            )
            .assertIsDisplayed()
    }

    @Test
    fun `GIVEN the per-device Sync copy is disabled WHEN the sign out dialog is shown THEN the old message is displayed`() {
        setContent(isPerDeviceSyncCopyEnabled = false)

        composeTestRule.onNodeWithText(testContext.getString(R.string.sign_out_dialog_message)).assertIsDisplayed()
    }

    @Test
    fun `GIVEN no sign out is in progress WHEN the dialog is displayed THEN the sign out button is enabled`() {
        composeTestRule.setContent {
            SignOutDialog(
                isSigningOut = false,
                onConfirmSignOut = {},
                onCancel = {},
            )
        }

        composeTestRule.onNodeWithTag(AccountSettingsTestTag.SIGN_OUT_DIALOG_CONFIRM_BUTTON).assertIsEnabled()
    }

    @Test
    fun `GIVEN a sign out is in progress WHEN the dialog is displayed THEN the sign out button is disabled`() {
        composeTestRule.setContent {
            SignOutDialog(
                isSigningOut = true,
                onConfirmSignOut = {},
                onCancel = {},
            )
        }

        composeTestRule.onNodeWithTag(AccountSettingsTestTag.SIGN_OUT_DIALOG_CONFIRM_BUTTON).assertIsNotEnabled()
    }

    private fun setContent(
        isSigningOut: Boolean = false,
        onConfirmSignOut: () -> Unit = {},
        onCancel: () -> Unit = {},
        isPerDeviceSyncCopyEnabled: Boolean = false,
    ) {
        composeTestRule.setContent {
            SignOutDialog(
                isSigningOut = isSigningOut,
                onConfirmSignOut = onConfirmSignOut,
                onCancel = onCancel,
                isPerDeviceSyncCopyEnabled = isPerDeviceSyncCopyEnabled,
            )
        }
    }
}
