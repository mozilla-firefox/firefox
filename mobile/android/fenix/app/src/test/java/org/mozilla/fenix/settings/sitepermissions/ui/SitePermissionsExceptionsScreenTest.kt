/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.sitepermissions.ui

import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasProgressBarRangeInfo
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.paging.LoadState
import androidx.paging.LoadStates
import androidx.paging.PagingData
import androidx.paging.compose.collectAsLazyPagingItems
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.MutableStateFlow
import mozilla.components.concept.engine.permission.SitePermissions
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R

@RunWith(AndroidJUnit4::class)
class SitePermissionsExceptionsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val mozilla = SitePermissions(origin = "https://www.mozilla.org:443", savedAt = 0)
    private val example = SitePermissions(origin = "http://example.com:8080", savedAt = 0)
    private val clicked = mutableListOf<SitePermissions>()
    private var clearAllClicks = 0
    private val fullyLoaded =
        LoadStates(
            refresh = LoadState.NotLoading(endOfPaginationReached = false),
            prepend = LoadState.NotLoading(endOfPaginationReached = true),
            append = LoadState.NotLoading(endOfPaginationReached = true),
        )

    @Test
    fun `GIVEN no exceptions WHEN the site permissions exceptions screen is displayed THEN the empty message is shown`() {
        setContent(exceptions = emptyList())

        composeTestRule.onNodeWithText(testContext.getString(R.string.no_site_exceptions)).assertIsDisplayed()
        composeTestRule.onNodeWithTag(SITE_PERMISSIONS_EXCEPTIONS_LIST_TEST_TAG).assertDoesNotExist()
        composeTestRule.onNode(hasProgressBarRangeInfo(ProgressBarRangeInfo.Indeterminate)).assertDoesNotExist()
    }

    @Test
    fun `GIVEN the exceptions are loading WHEN the site permissions exceptions screen is displayed THEN a progress indicator is shown`() {
        setContent(
            exceptions = emptyList(),
            loadStates = fullyLoaded.copy(refresh = LoadState.Loading, append = LoadState.NotLoading(false)),
        )

        composeTestRule.onNode(hasProgressBarRangeInfo(ProgressBarRangeInfo.Indeterminate)).assertIsDisplayed()
        composeTestRule.onNodeWithText(testContext.getString(R.string.no_site_exceptions)).assertDoesNotExist()
        composeTestRule.onNodeWithTag(SITE_PERMISSIONS_EXCEPTIONS_LIST_TEST_TAG).assertDoesNotExist()
    }

    @Test
    fun `GIVEN exceptions WHEN the site permissions exceptions screen is displayed THEN the sites without their default port and the clear all button are shown`() {
        setContent(exceptions = listOf(mozilla, example))

        composeTestRule
            .onNodeWithTag("$SITE_PERMISSIONS_EXCEPTIONS_ITEM_TEST_TAG.https://www.mozilla.org")
            .assertIsDisplayed()
        composeTestRule.onNodeWithText("https://www.mozilla.org").assertIsDisplayed()
        composeTestRule.onNodeWithText("http://example.com:8080").assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.clear_permissions_on_all_sites))
            .assertIsDisplayed()
        composeTestRule.onNodeWithText(testContext.getString(R.string.no_site_exceptions)).assertDoesNotExist()
    }

    @Test
    fun `WHEN an exception is clicked THEN its site permissions are opened`() {
        setContent(exceptions = listOf(mozilla, example))

        composeTestRule.onNodeWithText("http://example.com:8080").performClick()

        assertEquals(listOf(example), clicked)
    }

    @Test
    fun `WHEN the clear permissions on all sites button is clicked THEN clearing all site permissions is requested`() {
        setContent(exceptions = listOf(mozilla, example))

        composeTestRule.onNodeWithText(testContext.getString(R.string.clear_permissions_on_all_sites)).performClick()

        assertEquals(1, clearAllClicks)
    }

    private fun setContent(exceptions: List<SitePermissions>, loadStates: LoadStates = fullyLoaded) {
        composeTestRule.setContent {
            SitePermissionsExceptionsScreen(
                exceptions =
                    MutableStateFlow(PagingData.from(exceptions, sourceLoadStates = loadStates))
                        .collectAsLazyPagingItems(),
                onExceptionClick = { clicked.add(it) },
                onClearAllClick = { clearAllClicks++ },
            )
        }
    }
}
