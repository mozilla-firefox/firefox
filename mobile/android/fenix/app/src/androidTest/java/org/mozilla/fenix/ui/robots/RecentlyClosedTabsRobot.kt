/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.robots

import android.net.Uri
import android.util.Log
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import org.mozilla.fenix.R
import org.mozilla.fenix.helpers.Constants.TAG
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTime
import org.mozilla.fenix.helpers.TestHelper.mDevice
import org.mozilla.fenix.library.recentlyclosed.ui.RECENTLY_CLOSED_ITEM_TEST_TAG
import org.mozilla.fenix.library.recentlyclosed.ui.RECENTLY_CLOSED_LIST_TEST_TAG

/** Implementation of Robot Pattern for the recently closed tabs menu. */
class RecentlyClosedTabsRobot(private val composeTestRule: ComposeTestRule) {

    fun waitForListToExist() {
        Log.i(TAG, "waitForListToExist: Waiting for $waitingTime ms for recently closed tabs list to exist")
        composeTestRule.waitUntil(waitingTime) {
            composeTestRule.onAllNodesWithTag(RECENTLY_CLOSED_LIST_TEST_TAG).fetchSemanticsNodes().isNotEmpty()
        }
        Log.i(TAG, "waitForListToExist: Waited for $waitingTime ms for recently closed tabs list to exist")
    }

    fun verifyRecentlyClosedTabsMenuView() {
        Log.i(
            TAG,
            "verifyRecentlyClosedTabsMenuView: Trying to verify that the recently closed tabs menu view is visible",
        )
        composeTestRule.onNodeWithText(getStringResource(R.string.library_recently_closed_tabs)).assertIsDisplayed()
        Log.i(TAG, "verifyRecentlyClosedTabsMenuView: Verified that the recently closed tabs menu view is visible")
    }

    fun verifyEmptyRecentlyClosedTabsList() {
        Log.i(
            TAG,
            "verifyEmptyRecentlyClosedTabsList: Trying to verify that the empty recently closed tabs list is visible",
        )
        composeTestRule.onNodeWithText(getStringResource(R.string.recently_closed_empty_message)).assertIsDisplayed()
        Log.i(TAG, "verifyEmptyRecentlyClosedTabsList: Verified that the empty recently closed tabs list is visible")
    }

    fun verifyRecentlyClosedTabsPageTitle(title: String) {
        composeTestRule.onNodeWithText(title, useUnmergedTree = true).assertIsDisplayed()
    }

    fun verifyRecentlyClosedTabsUrl(expectedUrl: Uri) {
        Log.i(
            TAG,
            "verifyRecentlyClosedTabsUrl: Trying to verify that the recently closed tab with url: $expectedUrl is visible",
        )
        composeTestRule.onNodeWithTag("$RECENTLY_CLOSED_ITEM_TEST_TAG.$expectedUrl").assertIsDisplayed()
        Log.i(
            TAG,
            "verifyRecentlyClosedTabsUrl: Verified that the recently closed tab with url: $expectedUrl is visible",
        )
    }

    fun longTapSelectRecentlyClosedItem(url: Uri) {
        Log.i(TAG, "longTapSelectRecentlyClosedItem: Trying to long click the recently closed tab with url: $url")
        composeTestRule.onNodeWithTag("$RECENTLY_CLOSED_ITEM_TEST_TAG.$url").performTouchInput { longClick() }
        Log.i(TAG, "longTapSelectRecentlyClosedItem: Long clicked the recently closed tab with url: $url")
    }

    fun clickDeleteRecentlyClosedTabs(url: Uri) {
        Log.i(TAG, "clickDeleteRecentlyClosedTabs: Trying to click the recently closed tab item delete button")
        composeTestRule
            .onNode(
                hasContentDescription(getStringResource(R.string.history_delete_item)) and
                    hasAnyAncestor(hasTestTag("$RECENTLY_CLOSED_ITEM_TEST_TAG.$url"))
            )
            .performClick()
        Log.i(TAG, "clickDeleteRecentlyClosedTabs: Clicked the recently closed tab item delete button")
    }

    fun openMultiSelectMenu() {
        Log.i(TAG, "openMultiSelectMenu: Trying to click the multi-select toolbar more options button")
        composeTestRule
            .onNodeWithContentDescription(getStringResource(R.string.content_description_menu))
            .performClick()
        Log.i(TAG, "openMultiSelectMenu: Clicked the multi-select toolbar more options button")
    }

    class Transition(private val composeTestRule: ComposeTestRule) {
        fun clickRecentlyClosedItem(title: String, interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            Log.i(TAG, "clickRecentlyClosedItem: Trying to click the recently closed tab with title: $title")
            composeTestRule.onNodeWithText(title).performClick()
            Log.i(TAG, "clickRecentlyClosedItem: Clicked the recently closed tab with title: $title")
            Log.i(TAG, "clickRecentlyClosedItem: Waiting for device to be idle")
            mDevice.waitForIdle()
            Log.i(TAG, "clickRecentlyClosedItem: Waited for device to be idle")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }

        fun clickOpenInNewTab(interact: TabDrawerRobot.() -> Unit): TabDrawerRobot.Transition {
            Log.i(TAG, "clickOpenInNewTab: Trying to click the multi-select \"Open in a new tab\" context menu button")
            composeTestRule.openInNewTabOption().performClick()
            Log.i(TAG, "clickOpenInNewTab: Clicked the multi-select \"Open in a new tab\" context menu button")

            TabDrawerRobot(composeTestRule).interact()
            return TabDrawerRobot.Transition(composeTestRule)
        }

        fun clickOpenInPrivateTab(interact: TabDrawerRobot.() -> Unit): TabDrawerRobot.Transition {
            Log.i(
                TAG,
                "clickOpenInPrivateTab: Trying to click the multi-select \"Open in a private tab\" context menu button",
            )
            composeTestRule.openInPrivateTabOption().performClick()
            Log.i(TAG, "clickOpenInPrivateTab: Clicked the multi-select \"Open in a private tab\" context menu button")

            TabDrawerRobot(composeTestRule).interact()
            return TabDrawerRobot.Transition(composeTestRule)
        }

        fun clickShare(interact: ShareOverlayRobot.() -> Unit): ShareOverlayRobot.Transition {
            Log.i(TAG, "clickShare: Trying to click the share recently closed tabs button")
            composeTestRule.multipleSelectionShareButton().performClick()
            Log.i(TAG, "clickShare: Clicked the share recently closed tabs button")

            ShareOverlayRobot().interact()
            return ShareOverlayRobot.Transition()
        }

        fun goBackToHistoryMenu(interact: HistoryRobot.() -> Unit): HistoryRobot.Transition {
            Log.i(TAG, "goBackToHistoryMenu: Trying to click navigate up toolbar button")
            composeTestRule
                .onNodeWithContentDescription(getStringResource(R.string.action_bar_up_description))
                .performClick()
            Log.i(TAG, "goBackToHistoryMenu: Clicked navigate up toolbar button")

            HistoryRobot(composeTestRule).interact()
            return HistoryRobot.Transition(composeTestRule)
        }
    }
}

private fun ComposeTestRule.openInNewTabOption() =
    onNodeWithText(getStringResource(R.string.bookmark_menu_open_in_new_tab_button))

private fun ComposeTestRule.openInPrivateTabOption() =
    onNodeWithText(getStringResource(R.string.bookmark_menu_open_in_private_tab_button))

private fun ComposeTestRule.multipleSelectionShareButton() =
    onNodeWithContentDescription(getStringResource(R.string.browser_menu_share))
