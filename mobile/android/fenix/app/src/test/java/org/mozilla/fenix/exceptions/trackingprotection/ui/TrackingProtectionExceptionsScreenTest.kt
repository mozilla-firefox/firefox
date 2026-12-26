/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.exceptions.trackingprotection.ui

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.R as composeBaseR
import mozilla.components.concept.engine.content.blocking.TrackingProtectionException
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.exceptions.trackingprotection.ExceptionsFragmentState
import org.mozilla.fenix.exceptions.trackingprotection.fakes.FakeTrackingProtectionException
import org.mozilla.fenix.exceptions.trackingprotection.fakes.FakeTrackingProtectionExceptionsInteractor

@RunWith(AndroidJUnit4::class)
class TrackingProtectionExceptionsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val mozilla = FakeTrackingProtectionException(url = "https://www.mozilla.org")
    private val example = FakeTrackingProtectionException(url = "https://example.com")
    private val interactor = FakeTrackingProtectionExceptionsInteractor()

    @Test
    fun `GIVEN no exceptions WHEN the tracking protection exceptions screen is displayed THEN the empty message and learn more link are shown`() {
        setContent(items = emptyList())

        assertTopAppBarIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.exceptions_empty_message_description))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithContentDescription(
                testContext.getString(R.string.exceptions_empty_message_learn_more_link),
                substring = true,
            )
            .assertIsDisplayed()
        composeTestRule.onNodeWithTag(TRACKING_PROTECTION_EXCEPTIONS_LIST_TEST_TAG).assertDoesNotExist()
    }

    @Test
    fun `WHEN the learn more link is clicked THEN the learn more page is opened`() {
        setContent(items = emptyList())

        composeTestRule
            .onNodeWithContentDescription(
                testContext.getString(R.string.exceptions_empty_message_learn_more_link),
                substring = true,
            )
            .performClick()

        assertEquals(1, interactor.learnMoreCount)
    }

    @Test
    fun `GIVEN exceptions WHEN the tracking protection exceptions screen is displayed THEN the description, items with a delete button and turn on for all sites button are shown without the learn more link`() {
        setContent(items = listOf(mozilla, example))

        assertTopAppBarIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.enhanced_tracking_protection_exceptions))
            .assertIsDisplayed()
        composeTestRule.onNodeWithText("https://www.mozilla.org").assertIsDisplayed()
        composeTestRule.onNodeWithText("https://example.com").assertIsDisplayed()
        composeTestRule
            .onAllNodesWithContentDescription(testContext.getString(R.string.history_delete_item))
            .assertCountEquals(2)
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_tracking_protection_exceptions_turn_on_for_all))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithContentDescription(
                testContext.getString(R.string.exceptions_empty_message_learn_more_link),
                substring = true,
            )
            .assertDoesNotExist()
    }

    @Test
    fun `GIVEN normal and private mode exceptions for the same URL WHEN the tracking protection exceptions screen is displayed THEN both items are shown`() {
        setContent(items = listOf(mozilla, mozilla.copy()))

        assertEquals(
            2,
            composeTestRule.onAllNodesWithText("https://www.mozilla.org").fetchSemanticsNodes().size,
        )
    }

    @Test
    fun `WHEN the delete button of an exception item is clicked THEN that exception is deleted`() {
        setContent(items = listOf(mozilla, example))

        val deleteButton =
            composeTestRule.onAllNodesWithContentDescription(testContext.getString(R.string.history_delete_item))[1]
        deleteButton.assertIsDisplayed()
        deleteButton.performClick()

        assertEquals(listOf<TrackingProtectionException>(example), interactor.deleted)
    }

    @Test
    fun `WHEN the turn on for all sites button is clicked THEN all exceptions are deleted`() {
        setContent(items = listOf(mozilla, example))

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_tracking_protection_exceptions_turn_on_for_all))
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

    private fun setContent(items: List<TrackingProtectionException>) {
        composeTestRule.setContent {
            TrackingProtectionExceptionsScreen(
                state = ExceptionsFragmentState(items = items),
                interactor = interactor,
            )
        }
    }
}
