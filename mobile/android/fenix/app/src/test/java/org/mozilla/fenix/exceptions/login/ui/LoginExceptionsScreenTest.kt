/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.exceptions.login.ui

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.R as composeBaseR
import mozilla.components.feature.logins.exceptions.LoginException
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.exceptions.login.ExceptionsFragmentState
import org.mozilla.fenix.exceptions.login.fakes.FakeLoginException
import org.mozilla.fenix.exceptions.login.fakes.FakeLoginExceptionsInteractor

@RunWith(AndroidJUnit4::class)
class LoginExceptionsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val mozilla = FakeLoginException(id = 1, origin = "https://www.mozilla.org")
    private val example = FakeLoginException(id = 2, origin = "https://example.com")
    private val interactor = FakeLoginExceptionsInteractor()
    private val appName = testContext.getString(R.string.app_name)

    @Test
    fun `GIVEN no exceptions WHEN the logins exceptions screen is displayed THEN the empty message is shown`() {
        setContent(items = emptyList())

        assertTopAppBarIsDisplayed()
        composeTestRule
            .onNodeWithText(
                testContext.getString(R.string.preferences_passwords_exceptions_description_empty_2, appName)
            )
            .assertIsDisplayed()
        composeTestRule.onNodeWithTag(LOGIN_EXCEPTIONS_LIST_TEST_TAG).assertDoesNotExist()
    }

    @Test
    fun `GIVEN exceptions WHEN the logins exceptions screen is displayed THEN the description, items with a delete button and remove all button are shown`() {
        setContent(items = listOf(mozilla, example))

        assertTopAppBarIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_passwords_exceptions_description_2, appName))
            .assertIsDisplayed()
        composeTestRule.onNodeWithText("https://www.mozilla.org").assertIsDisplayed()
        composeTestRule.onNodeWithText("https://example.com").assertIsDisplayed()
        composeTestRule
            .onAllNodesWithContentDescription(testContext.getString(R.string.history_delete_item))
            .assertCountEquals(2)
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_passwords_exceptions_remove_all))
            .assertIsDisplayed()
    }

    @Test
    fun `WHEN the delete button of an exception item is clicked THEN that exception is deleted`() {
        setContent(items = listOf(mozilla, example))

        val deleteButton =
            composeTestRule.onAllNodesWithContentDescription(testContext.getString(R.string.history_delete_item))[1]
        deleteButton.assertIsDisplayed()
        deleteButton.performClick()

        assertEquals(listOf<LoginException>(example), interactor.deleted)
    }

    @Test
    fun `WHEN the remove all button is clicked THEN all exceptions are deleted`() {
        setContent(items = listOf(mozilla, example))

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_passwords_exceptions_remove_all))
            .performClick()

        assertEquals(1, interactor.deleteAllCount)
    }

    @Test
    fun `WHEN the navigate up button is clicked THEN the screen is navigated up`() {
        setContent(items = emptyList())

        navigateUpButton().performClick()

        assertEquals(1, interactor.navigateUpCount)
    }

    private fun assertTopAppBarIsDisplayed() {
        composeTestRule.onNodeWithText(testContext.getString(R.string.preference_exceptions)).assertIsDisplayed()
        navigateUpButton().assertIsDisplayed()
    }

    private fun navigateUpButton() =
        composeTestRule.onNodeWithContentDescription(
            testContext.getString(composeBaseR.string.mozac_compose_base_top_app_bar_navigate_up_content_description)
        )

    private fun setContent(items: List<LoginException>) {
        composeTestRule.setContent {
            LoginExceptionsScreen(
                state = ExceptionsFragmentState(items = items),
                interactor = interactor,
            )
        }
    }
}
