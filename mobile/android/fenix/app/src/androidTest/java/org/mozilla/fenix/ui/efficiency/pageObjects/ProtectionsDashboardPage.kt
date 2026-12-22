/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.pageObjects

import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import org.mozilla.fenix.helpers.HomeActivityIntentTestRule
import org.mozilla.fenix.helpers.TestHelper.mDevice
import org.mozilla.fenix.ui.efficiency.core.WaitPolicy
import org.mozilla.fenix.ui.efficiency.helpers.BasePage
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.helpers.SwipeDirection
import org.mozilla.fenix.ui.efficiency.navigation.PageObjectContract
import org.mozilla.fenix.ui.efficiency.navigation.PageObjectKind
import org.mozilla.fenix.ui.efficiency.selectors.ProtectionsDashboardSelectors

@PageObjectContract(PageObjectKind.SELECTOR_ONLY)
class ProtectionsDashboardPage(composeRule: AndroidComposeTestRule<HomeActivityIntentTestRule, *>) :
    BasePage(composeRule) {
    override val pageName = "ProtectionsDashboardPage"

    // A transient bottom sheet with no navigation edge. Tests reach it explicitly, from the tabs tray pill
    // (on.tabDrawer.openTrackersBlockedDashboard()) or from the Trust Panel's 30-day row.

    override val selectorCatalog = ProtectionsDashboardSelectors

    /**
     * Assert the dashboard's documented elements: the "Trackers blocked in the last 30 days" header, the "trackers
     * blocked in total" subtitle, and the expected [categories] rows (categories with 0 blocked are hidden). The shield
     * icon has no content description and the 30-day count varies between runs, so the header title stands in for that
     * section; [verifyTrackersBlockedLast30DaysCount] checks a known count.
     */
    fun verifyDashboardElements(vararg categories: Selector): ProtectionsDashboardPage {
        mozVerify(ProtectionsDashboardSelectors.DASHBOARD_CLOSE_HANDLE)
        mozVerify(ProtectionsDashboardSelectors.TRACKERS_BLOCKED_LAST_30_DAYS_TITLE)
        mozVerify(ProtectionsDashboardSelectors.TOTAL_TRACKERS_BLOCKED_SUBTITLE)
        categories.forEach { mozVerify(it) }
        return verifyClearCookiesAndSiteDataButton()
    }

    /** Assert the dashboard's zero-state headline is displayed and no category rows are shown. */
    fun verifyZeroStateElements(): ProtectionsDashboardPage {
        mozVerify(ProtectionsDashboardSelectors.DASHBOARD_CLOSE_HANDLE)
        mozVerify(ProtectionsDashboardSelectors.EMPTY_30_DAY_TITLE)
        verifyClearCookiesAndSiteDataButton()
        return verifyCategoriesNotShown(
            ProtectionsDashboardSelectors.CROSS_SITE_COOKIES_CATEGORY,
            ProtectionsDashboardSelectors.SOCIAL_MEDIA_TRACKERS_CATEGORY,
            ProtectionsDashboardSelectors.FINGERPRINTERS_CATEGORY,
            ProtectionsDashboardSelectors.TRACKING_CONTENT_CATEGORY,
            ProtectionsDashboardSelectors.CRYPTOMINERS_CATEGORY,
        )
    }

    /** Assert the "Clear cookies and site data" row is displayed. */
    fun verifyClearCookiesAndSiteDataButton(): ProtectionsDashboardPage {
        mozVerify(ProtectionsDashboardSelectors.CLEAR_COOKIES_AND_SITE_DATA_BUTTON)
        return this
    }

    /** Tap the "Clear cookies and site data" row, which opens Delete browsing data. */
    fun openDeleteBrowsingData(): ProtectionsDashboardPage {
        mozClick(ProtectionsDashboardSelectors.CLEAR_COOKIES_AND_SITE_DATA_BUTTON, WaitPolicy.Poll())
        return this
    }

    /** Assert the rows of [categories] are not shown, as no trackers of theirs were blocked in the last 30 days. */
    fun verifyCategoriesNotShown(vararg categories: Selector): ProtectionsDashboardPage {
        categories.forEach { mozWaitUntilAbsent(it) }
        return this
    }

    /** Assert the header shows [count] trackers blocked in the last 30 days. */
    fun verifyTrackersBlockedLast30DaysCount(count: Int): ProtectionsDashboardPage {
        mozVerify(ProtectionsDashboardSelectors.TRACKERS_BLOCKED_LAST_30_DAYS_COUNT(count))
        return this
    }

    /**
     * Swipe the bottom sheet down until dismissed. The drag is View-layer BottomSheetBehavior, so swipe the sheet view
     * itself (through UIAutomator), not the Compose handle.
     */
    fun swipeToDismiss(): ProtectionsDashboardPage {
        mozSwipeElementUntilAbsent(ProtectionsDashboardSelectors.DASHBOARD_SHEET, SwipeDirection.DOWN)
        return this
    }

    /**
     * Tap the scrim above the (fit-to-contents) sheet to dismiss. A coordinate tap near the top is used because
     * clicking the touch_outside view by its centre lands on the tall sheet, not the scrim.
     */
    fun tapOutsideToDismiss(): ProtectionsDashboardPage {
        mDevice.click(mDevice.displayWidth / 2, mDevice.displayHeight / 8)
        mozWaitUntilAbsent(ProtectionsDashboardSelectors.DASHBOARD_CLOSE_HANDLE)
        return this
    }
}
