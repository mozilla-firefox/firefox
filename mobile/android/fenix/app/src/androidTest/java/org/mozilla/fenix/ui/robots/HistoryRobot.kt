/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.robots

import android.net.Uri
import android.text.format.DateUtils
import android.util.Log
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.RootMatchers.isDialog
import androidx.test.espresso.matcher.ViewMatchers
import androidx.test.espresso.matcher.ViewMatchers.hasSibling
import androidx.test.espresso.matcher.ViewMatchers.isDisplayed
import androidx.test.espresso.matcher.ViewMatchers.withContentDescription
import androidx.test.espresso.matcher.ViewMatchers.withEffectiveVisibility
import androidx.test.espresso.matcher.ViewMatchers.withId
import androidx.test.espresso.matcher.ViewMatchers.withText
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiSelector
import androidx.test.uiautomator.Until
import org.hamcrest.Matchers.allOf
import org.junit.Assert.assertTrue
import org.mozilla.fenix.R
import org.mozilla.fenix.helpers.Constants.TAG
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.helpers.MatcherHelper.assertUIObjectExists
import org.mozilla.fenix.helpers.MatcherHelper.itemContainingText
import org.mozilla.fenix.helpers.MatcherHelper.itemWithDescription
import org.mozilla.fenix.helpers.MatcherHelper.itemWithResId
import org.mozilla.fenix.helpers.MatcherHelper.itemWithResIdContainingText
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTime
import org.mozilla.fenix.helpers.TestHelper.appContext
import org.mozilla.fenix.helpers.TestHelper.mDevice
import org.mozilla.fenix.helpers.TestHelper.packageName
import org.mozilla.fenix.helpers.TestHelper.snackbarButton
import org.mozilla.fenix.helpers.click
import org.mozilla.fenix.helpers.ext.waitNotNull
import org.mozilla.fenix.library.historymetadata.ui.HISTORY_METADATA_GROUP_ITEM_TEST_TAG
import org.mozilla.fenix.library.historymetadata.ui.HISTORY_METADATA_GROUP_LIST_TEST_TAG

/** Implementation of Robot Pattern for the history menu. */
class HistoryRobot(private val composeTestRule: ComposeTestRule) {

    fun verifyHistoryMenuView(historyItemExists: Boolean = false) {
        mDevice.waitForIdle()
        assertUIObjectExists(
            itemContainingText("History"),
            itemWithDescription(getStringResource(R.string.action_bar_up_description)),
            itemWithResId("$packageName:id/history_search"),
            itemWithResId("$packageName:id/history_delete"),
            itemWithResId("$packageName:id/recently_closed_tabs_header"),
            itemWithResId("$packageName:id/recently_closed_tabs_description"),
            if (historyItemExists) {
                itemWithResId("$packageName:id/history_list")
            } else {
                itemWithResId("$packageName:id/history_empty_view")
            },
        )
    }

    fun verifyEmptyHistoryView() {
        Log.i(TAG, "verifyEmptyHistoryView: Waiting for $waitingTime ms for empty history list view to exist")
        mDevice.findObject(UiSelector().text("No history here")).waitForExists(waitingTime)
        Log.i(TAG, "verifyEmptyHistoryView: Waited for $waitingTime ms for empty history list view to exist")

        Log.i(TAG, "verifyEmptyHistoryView: Trying to verify empty history list view")
        onView(
                allOf(
                    withId(R.id.history_empty_view),
                    withEffectiveVisibility(ViewMatchers.Visibility.VISIBLE),
                )
            )
            .check(matches(withText("No history here")))
        Log.i(TAG, "verifyEmptyHistoryView: Verified empty history list view")
    }

    fun verifyHistoryListExists() = assertUIObjectExists(itemWithResId("$packageName:id/history_list"))

    fun verifyVisitedTimeTitle(timestamp: Long = System.currentTimeMillis()) {
        val expectedTitle =
            DateUtils.formatDateTime(
                appContext,
                timestamp,
                DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_SHOW_YEAR,
            )
        mDevice.waitNotNull(
            Until.findObject(By.text(expectedTitle)),
            waitingTime,
        )
        Log.i(TAG, "verifyVisitedTimeTitle: Trying to verify \"$expectedTitle\" chronological timeline title")
        onView(withId(R.id.header_title)).check(matches(withText(expectedTitle)))
        Log.i(TAG, "verifyVisitedTimeTitle: Verified \"$expectedTitle\" chronological timeline title")
    }

    fun verifyHistoryItemExists(shouldExist: Boolean, item: String) =
        assertUIObjectExists(itemContainingText(item), exists = shouldExist)

    fun verifyFirstTestPageTitle(title: String) {
        Log.i(TAG, "verifyFirstTestPageTitle: Trying to verify $title page title is visible")
        testPageTitle()
            .check(matches(withEffectiveVisibility(ViewMatchers.Visibility.VISIBLE)))
            .check(matches(withText(title)))
        Log.i(TAG, "verifyFirstTestPageTitle: Verified $title page title is visible")
    }

    fun verifyTestPageUrl(expectedUrl: Uri) {
        Log.i(TAG, "verifyTestPageUrl: Trying to verify page url: $expectedUrl is displayed")
        pageUrl(expectedUrl.toString()).check(matches(isDisplayed()))
        Log.i(TAG, "verifyTestPageUrl: Verified page url: $expectedUrl is displayed")
    }

    fun verifyDeleteConfirmationMessage() =
        assertUIObjectExists(
            itemWithResIdContainingText(
                "$packageName:id/title",
                getStringResource(R.string.delete_history_prompt_title),
            ),
            itemWithResIdContainingText(
                "$packageName:id/body",
                getStringResource(R.string.delete_history_prompt_body_2),
            ),
        )

    fun longTapSelectSearchGroupItem(url: Uri) {
        waitForSearchGroupList(composeTestRule)
        Log.i(TAG, "longTapSelectSearchGroupItem: Trying to long click the search group item with url: $url")
        composeTestRule.onNodeWithTag("$HISTORY_METADATA_GROUP_ITEM_TEST_TAG.$url").performTouchInput { longClick() }
        Log.i(TAG, "longTapSelectSearchGroupItem: Long clicked the search group item with url: $url")
    }

    fun verifySearchGroupItemUrl(expectedUrl: Uri) {
        waitForSearchGroupList(composeTestRule)
        Log.i(TAG, "verifySearchGroupItemUrl: Trying to verify search group item url: $expectedUrl is displayed")
        composeTestRule.onNodeWithText(expectedUrl.toString(), useUnmergedTree = true).assertIsDisplayed()
        Log.i(TAG, "verifySearchGroupItemUrl: Verified search group item url: $expectedUrl is displayed")
    }

    fun clickDeleteSearchGroupItemButton(url: Uri) {
        waitForSearchGroupList(composeTestRule)
        Log.i(TAG, "clickDeleteSearchGroupItemButton: Trying to click the delete button for search group item: $url")
        composeTestRule
            .onNode(
                hasContentDescription(getStringResource(R.string.history_delete_item)) and
                    hasAnyAncestor(hasTestTag("$HISTORY_METADATA_GROUP_ITEM_TEST_TAG.$url"))
            )
            .performClick()
        Log.i(TAG, "clickDeleteSearchGroupItemButton: Clicked the delete button for search group item: $url")
    }

    fun clickDeleteHistoryButton(item: String) {
        Log.i(TAG, "clickDeleteHistoryButton: Trying to click delete history button for item: $item")
        deleteButton(item).click()
        Log.i(TAG, "clickDeleteHistoryButton: Clicked delete history button for item: $item")
    }

    fun verifyDeleteHistoryItemButton(historyItemTitle: String) {
        Log.i(
            TAG,
            "verifyDeleteHistoryItemButton: Trying to verify delete history button for item: $historyItemTitle is visible",
        )
        deleteButton(historyItemTitle).check(matches(withEffectiveVisibility(ViewMatchers.Visibility.VISIBLE)))
        Log.i(
            TAG,
            "verifyDeleteHistoryItemButton: Verified delete history button for item: $historyItemTitle is visible",
        )
    }

    fun clickDeleteAllHistoryButton() {
        Log.i(TAG, "clickDeleteAllHistoryButton: Trying to click delete all history button")
        deleteButton().click()
        Log.i(TAG, "clickDeleteAllHistoryButton: Clicked delete all history button")
    }

    fun selectEverythingOption() {
        Log.i(TAG, "selectEverythingOption: Trying to click \"Everything\" dialog option")
        deleteHistoryEverythingOption().click()
        Log.i(TAG, "selectEverythingOption: Clicked \"Everything\" dialog option")
    }

    fun confirmDeleteAllHistory() {
        Log.i(TAG, "confirmDeleteAllHistory: Trying to click \"Delete\" dialog button")
        onView(withText("Delete")).inRoot(isDialog()).check(matches(isDisplayed())).click()
        Log.i(TAG, "confirmDeleteAllHistory: Clicked \"Delete\" dialog button")
    }

    fun cancelDeleteHistory() {
        Log.i(TAG, "cancelDeleteHistory: Trying to click \"Cancel\" dialog button")
        mDevice
            .findObject(UiSelector().textContains(getStringResource(R.string.delete_browsing_data_prompt_cancel)))
            .click()
        Log.i(TAG, "cancelDeleteHistory: Clicked \"Cancel\" dialog button")
    }

    fun verifyUndoDeleteSnackBarButton() {
        Log.i(TAG, "verifyUndoDeleteSnackBarButton: Trying to verify \"Undo\" snackbar button")
        assertTrue(snackbarButton!!.children.count { it.text == "UNDO" } == 1)
        Log.i(TAG, "verifyUndoDeleteSnackBarButton: Verified \"Undo\" snackbar button")
    }

    fun verifySearchGroupDisplayed(shouldBeDisplayed: Boolean, searchTerm: String, groupSize: Int) =
        // checks if the search group exists in the Recently visited section
        assertUIObjectExists(
            itemContainingText(searchTerm).getFromParent(UiSelector().text("$groupSize sites")),
            exists = shouldBeDisplayed,
        )

    fun openSearchGroup(searchTerm: String) {
        Log.i(TAG, "openSearchGroup: Waiting for $waitingTime ms for search group: $searchTerm to exist")
        mDevice.findObject(UiSelector().text(searchTerm)).waitForExists(waitingTime)
        Log.i(TAG, "openSearchGroup: Waited for $waitingTime ms for search group: $searchTerm to exist")
        Log.i(TAG, "openSearchGroup: Trying to click search group: $searchTerm")
        mDevice.findObject(UiSelector().text(searchTerm)).click()
        Log.i(TAG, "openSearchGroup: Clicked search group: $searchTerm")
    }

    class Transition(private val composeTestRule: ComposeTestRule) {
        fun goBackToHomeScreen(interact: HomeScreenRobot.() -> Unit): HomeScreenRobot.Transition {
            Log.i(TAG, "goBackToHomeScreen: Trying to click go back button")
            onView(withContentDescription("Navigate up")).click()
            Log.i(TAG, "goBackToHomeScreen: Clicked go back button")

            HomeScreenRobot(composeTestRule).interact()
            return HomeScreenRobot.Transition(composeTestRule)
        }

        fun goBack(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(TAG, "goBack: Trying to click go back menu button")
            onView(withContentDescription("Navigate up")).click()
            Log.i(TAG, "goBack: Clicked go back menu button")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun openWebsite(url: Uri, interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            assertUIObjectExists(itemContainingText(url.toString()))
            Log.i(TAG, "openWebsite: Trying to click history item with url: $url")
            onView(withText(url.toString())).click()
            Log.i(TAG, "openWebsite: Clicked history item with url: $url")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun openWebsiteFromSearchGroup(url: Uri, interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            waitForSearchGroupList(composeTestRule)
            Log.i(TAG, "openWebsiteFromSearchGroup: Trying to click group item with url: $url")
            composeTestRule.onNodeWithTag("$HISTORY_METADATA_GROUP_ITEM_TEST_TAG.$url").performClick()
            Log.i(TAG, "openWebsiteFromSearchGroup: Clicked group item with url: $url")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun openRecentlyClosedTabs(interact: RecentlyClosedTabsRobot.() -> Unit): RecentlyClosedTabsRobot.Transition {
            Log.i(
                TAG,
                "openRecentlyClosedTabs: Waiting for $waitingTime ms for \"Recently closed tabs\" button to exist",
            )
            recentlyClosedTabsListButton().waitForExists(waitingTime)
            Log.i(
                TAG,
                "openRecentlyClosedTabs: Waited for $waitingTime ms for \"Recently closed tabs\" button to exist",
            )
            Log.i(TAG, "openRecentlyClosedTabs: Trying to click \"Recently closed tabs\" button")
            recentlyClosedTabsListButton().click()
            Log.i(TAG, "openRecentlyClosedTabs: Clicked \"Recently closed tabs\" button")

            RecentlyClosedTabsRobot(composeTestRule).interact()
            return RecentlyClosedTabsRobot.Transition(composeTestRule)
        }

        fun clickSearchButton(interact: SearchRobot.() -> Unit): SearchRobot.Transition {
            Log.i(TAG, "clickSearchButton: Trying to click search history button")
            itemWithResId("$packageName:id/history_search").click()
            Log.i(TAG, "clickSearchButton: Clicked search history button")

            SearchRobot(composeTestRule).interact()
            return SearchRobot.Transition(composeTestRule)
        }
    }
}

fun historyMenu(composeTestRule: ComposeTestRule, interact: HistoryRobot.() -> Unit): HistoryRobot.Transition {
    HistoryRobot(composeTestRule).interact()
    return HistoryRobot.Transition(composeTestRule)
}

private fun testPageTitle() = onView(withId(R.id.title))

private fun pageUrl(url: String) = onView(allOf(withId(R.id.url), withText(url)))

private fun deleteButton(title: String) = onView(allOf(withContentDescription("Delete"), hasSibling(withText(title))))

private fun deleteButton() = onView(withId(R.id.history_delete))

private fun deleteHistoryEverythingOption() =
    mDevice.findObject(
        UiSelector()
            .textContains(getStringResource(R.string.delete_history_prompt_button_everything))
            .resourceId("$packageName:id/everything_button")
    )

private fun recentlyClosedTabsListButton() =
    mDevice.findObject(UiSelector().resourceId("$packageName:id/recently_closed_tabs_header"))

private fun waitForSearchGroupList(composeTestRule: ComposeTestRule) {
    Log.i(TAG, "waitForSearchGroupList: Waiting for $waitingTime ms for the search group list to exist")
    composeTestRule.waitUntil(waitingTime) {
        composeTestRule.onAllNodesWithTag(HISTORY_METADATA_GROUP_LIST_TEST_TAG).fetchSemanticsNodes().isNotEmpty()
    }
    Log.i(TAG, "waitForSearchGroupList: Waited for $waitingTime ms for the search group list to exist")
}
