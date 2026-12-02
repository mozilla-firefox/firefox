/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.prompts.creditcard

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performSemanticsAction
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.R as composeBaseR
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CreditCardSheetTest {

    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `GIVEN no content description WHEN the handle is activated THEN it is described as close and the dismiss request is invoked`() {
        var dismissRequests = 0
        composeTestRule.setContent { CreditCardSheet(onRequestDismiss = { dismissRequests++ }) {} }

        composeTestRule
            .onNodeWithContentDescription(
                testContext.getString(composeBaseR.string.mozac_compose_base_close_button_content_description)
            )
            .performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(1, dismissRequests)
    }

    @Test
    fun `GIVEN a content description WHEN the handle is activated THEN it is described with it and the dismiss request is invoked`() {
        var dismissRequests = 0
        composeTestRule.setContent {
            CreditCardSheet(onRequestDismiss = { dismissRequests++ }, contentDescription = "Cancel") {}
        }

        composeTestRule.onNodeWithContentDescription("Cancel").performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(1, dismissRequests)
    }
}
