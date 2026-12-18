/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.creditcards.ui

import androidx.compose.ui.focus.FocusManager
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.support.test.robolectric.testContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R

@RunWith(AndroidJUnit4::class)
class CreditCardEditorScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private var focusManager: FocusManager? = null

    @After
    fun tearDown() {
        composeTestRule.runOnUiThread { focusManager?.clearFocus(force = true) }
        composeTestRule.waitForIdle()
    }

    @Test
    fun `WHEN non-digits or more than 4 digits are typed as the security code THEN the field and the store keep the first 4 digits`() {
        val store = CreditCardEditorStore(initialState = createState(showSecurityCodeField = true))
        setContent(store)

        val field = composeTestRule.onNodeWithTag(CreditCardEditorTestTags.SECURITY_CODE_FIELD)
        "1a2345".forEach { field.performTextInput(it.toString()) }
        composeTestRule.waitForIdle()

        assertEquals("1234", store.state.securityCode)
        assertEquals(4, field.fetchSemanticsNode().config[SemanticsProperties.EditableText].length)
    }

    @Test
    fun `GIVEN the per-device Sync copy is enabled WHEN the delete dialog is shown THEN it says the card is deleted on all synced devices`() {
        val store =
            CreditCardEditorStore(
                initialState = createState(showDeleteDialog = true, isPerDeviceSyncCopyEnabled = true)
            )
        setContent(store)

        composeTestRule
            .onNodeWithText(
                testContext.getString(
                    R.string.credit_cards_delete_dialog_confirmation_3,
                    testContext.getString(R.string.app_name),
                )
            )
            .assertIsDisplayed()
    }

    @Test
    fun `GIVEN the per-device Sync copy is disabled WHEN the delete dialog is shown THEN the old message is displayed`() {
        val store =
            CreditCardEditorStore(
                initialState = createState(showDeleteDialog = true, isPerDeviceSyncCopyEnabled = false)
            )
        setContent(store)

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.credit_cards_delete_dialog_confirmation_2))
            .assertIsDisplayed()
    }

    private fun setContent(store: CreditCardEditorStore) {
        composeTestRule.setContent {
            focusManager = LocalFocusManager.current
            CreditCardEditorScreen(store)
        }
    }
}
