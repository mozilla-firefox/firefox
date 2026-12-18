/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.pageObjects

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.graphics.Point
import android.os.SystemClock
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiScrollable
import androidx.test.uiautomator.UiSelector
import androidx.test.uiautomator.Until
import java.util.regex.Pattern
import org.mozilla.fenix.helpers.HomeActivityIntentTestRule
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTime
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTimeShort
import org.mozilla.fenix.helpers.TestHelper.appContext
import org.mozilla.fenix.helpers.TestHelper.mDevice
import org.mozilla.fenix.ui.efficiency.helpers.BasePage
import org.mozilla.fenix.ui.efficiency.selectors.LauncherSelectors
import org.mozilla.fenix.widget.SearchWidgets

/**
 * The device launcher (home screen), used to exercise Firefox's static app shortcuts.
 *
 * No navigation edge is registered and this page is intentionally NOT part of PageContext: the launcher is a separate
 * app whose home screen is reached by pressing the device Home button, not a screen the navigation graph can route to,
 * and registering it would pull the launcher's (inherently flaky) presence into the shared reachability suite. Tests
 * instantiate it locally and drive it via [pressDeviceHomeScreen].
 */
class LauncherPage(composeRule: AndroidComposeTestRule<HomeActivityIntentTestRule, *>) : BasePage(composeRule) {
    override val pageName = "LauncherPage"

    override val selectorCatalog = LauncherSelectors

    /** Drops to the device launcher (its home screen) by pressing the device Home button. */
    fun pressDeviceHomeScreen(): LauncherPage {
        mDevice.pressHome()
        mDevice.waitForIdle()
        return this
    }

    /**
     * Opens the app drawer and long-presses the Firefox icon until its static app-shortcut popup is up. The icon lives
     * in the drawer, not the home screen (the launcher doesn't reliably pin it to the workspace), and the long-press
     * can start a drag or the popup can vanish, so each attempt re-opens the drawer and retries up to
     * [MAX_SHORTCUT_MENU_ATTEMPTS] times before failing here.
     */
    fun openAppShortcutMenu(): LauncherPage {
        repeat(MAX_SHORTCUT_MENU_ATTEMPTS) {
            if (openDrawerAndScrollToFirefoxIcon()) {
                // mozLongClick so the selector is resolved and the action logged through the test harness.
                mozLongClick(LauncherSelectors.FIREFOX_APP_ICON)
                val popupShown =
                    mDevice
                        .findObject(UiSelector().text(LauncherSelectors.NEW_TAB_SHORTCUT.value))
                        .waitForExists(waitingTimeShort)
                if (popupShown) {
                    return this
                }
            }
            mDevice.pressBack()
            mDevice.waitForIdle()
        }
        throw AssertionError("App-shortcut popup never appeared after $MAX_SHORTCUT_MENU_ATTEMPTS attempts")
    }

    /** Verifies the system "pin widget to Home screen" prompt (raised by requestPinAppWidget) is displayed. */
    fun verifyAddWidgetPromptShown(): LauncherPage {
        val shown = mDevice.wait(Until.findObject(By.text(ADD_WIDGET_PROMPT_BUTTON_PATTERN)), waitingTime) != null
        if (!shown) {
            throw AssertionError("Add-widget system prompt was not shown")
        }
        return this
    }

    /** Dismisses the system pin-widget prompt via its Cancel button. */
    fun cancelAddWidgetPrompt(): LauncherPage {
        mozClick(LauncherSelectors.SYSTEM_PROMPT_CANCEL_BUTTON)
        mDevice.waitForIdle()
        return this
    }

    /** Confirms the pin-widget dialog, tapping "Add to home screen" (Android S+) or "Add automatically" (pre-S). */
    fun confirmAddSearchWidgetToHomeScreen(): LauncherPage {
        val confirmButton =
            if (
                mDevice.wait(
                    Until.findObject(By.textContains(LauncherSelectors.SYSTEM_PROMPT_ADD_WIDGET_BUTTON.value)),
                    waitingTime,
                ) != null
            ) {
                LauncherSelectors.SYSTEM_PROMPT_ADD_WIDGET_BUTTON
            } else {
                LauncherSelectors.SYSTEM_PROMPT_ADD_WIDGET_BUTTON_LEGACY
            }
        mozClick(confirmButton)
        mDevice.waitForIdle()
        return this
    }

    /** Verifies the widget is pinned (a bound widget id exists) and visible on a home-screen page. */
    fun verifySearchWidgetOnHomeScreen(): LauncherPage {
        if (!waitForPinnedSearchWidget(present = true)) {
            throw AssertionError("No search widget id was bound after adding the widget")
        }
        if (!focusWidgetPage()) {
            throw AssertionError("Search widget was not found on any home-screen page after being added")
        }
        mozVerify(LauncherSelectors.SEARCH_WIDGET, timeout = waitingTime)
        return this
    }

    /** Taps the widget's search box, which launches Firefox into search (the awesomebar opens in edit mode). */
    fun openSearchFromWidget(): LauncherPage {
        if (!widgetExists() && !focusWidgetPage()) {
            throw AssertionError("Search widget was not found on any home-screen page before interacting with it")
        }
        mozClick(LauncherSelectors.SEARCH_WIDGET)
        mDevice.waitForIdle()
        return this
    }

    /**
     * Removes the pinned widget by long-pressing and dragging it to the launcher's top "Remove" target (the Pixel
     * Launcher offers a drag target, not a tappable button). Retries up to [MAX_REMOVE_ATTEMPTS] times if the drag
     * misses.
     */
    fun removeSearchWidget(): LauncherPage {
        repeat(MAX_REMOVE_ATTEMPTS) {
            if (focusWidgetPage()) {
                val widget = mDevice.findObject(By.descContains(LauncherSelectors.SEARCH_WIDGET.value))
                if (widget != null) {
                    widget.drag(
                        Point(mDevice.displayWidth / 2, (mDevice.displayHeight * REMOVE_TARGET_Y_FRACTION).toInt()),
                        DRAG_SPEED,
                    )
                    mDevice.waitForIdle()
                    // Confirm via bound-widget-id state: the drag can bounce the launcher to another page.
                    if (waitForPinnedSearchWidget(present = false)) {
                        return this
                    }
                }
            }
            mDevice.pressBack()
            mDevice.waitForIdle()
        }
        throw AssertionError("Search widget was still pinned after $MAX_REMOVE_ATTEMPTS removal attempts")
    }

    /** Verifies the search widget is no longer pinned, via the Android-level bound-widget-id state. */
    fun verifySearchWidgetAbsent(): LauncherPage {
        if (!waitForPinnedSearchWidget(present = false)) {
            throw AssertionError("A search widget id was still bound after removal")
        }
        return this
    }

    /** The number of bound widget ids across every search widget provider; 0 means no search widget is pinned. */
    internal fun pinnedSearchWidgetCount(): Int {
        val manager = AppWidgetManager.getInstance(appContext)
        return SearchWidgets.providers.keys.sumOf {
            manager.getAppWidgetIds(ComponentName(appContext, it)).size
        }
    }

    /** Polls the bound-widget-id state until it matches [present] (a widget pinned, or none), up to [waitingTime]. */
    private fun waitForPinnedSearchWidget(present: Boolean): Boolean {
        val deadline = SystemClock.uptimeMillis() + waitingTime
        while (SystemClock.uptimeMillis() < deadline) {
            if ((pinnedSearchWidgetCount() > 0) == present) {
                return true
            }
            SystemClock.sleep(WIDGET_STATE_POLL_INTERVAL)
        }
        return (pinnedSearchWidgetCount() > 0) == present
    }

    /**
     * Brings the page holding the widget into view, returning whether it was found. The Pixel Launcher auto-places the
     * widget on a secondary page, so this presses Home then swipes across pages until the widget resolves.
     */
    private fun focusWidgetPage(): Boolean {
        mDevice.pressHome()
        mDevice.waitForIdle()
        repeat(MAX_HOME_PAGES) {
            if (widgetExists()) {
                return true
            }
            mDevice.swipe(
                (mDevice.displayWidth * 0.9).toInt(),
                mDevice.displayHeight / 2,
                (mDevice.displayWidth * 0.1).toInt(),
                mDevice.displayHeight / 2,
                SWIPE_STEPS,
            )
            mDevice.waitForIdle()
        }
        return widgetExists()
    }

    private fun widgetExists() =
        mDevice.findObject(UiSelector().descriptionContains(LauncherSelectors.SEARCH_WIDGET.value)).exists()

    /** Swipes up to open the app drawer and scrolls the Firefox icon into view; returns whether it is present. */
    private fun openDrawerAndScrollToFirefoxIcon(): Boolean {
        val startY = (mDevice.displayHeight * 0.8).toInt()
        val endY = (mDevice.displayHeight * 0.2).toInt()
        mDevice.swipe(mDevice.displayWidth / 2, startY, mDevice.displayWidth / 2, endY, SWIPE_STEPS)
        mDevice.waitForIdle()

        val appName = LauncherSelectors.FIREFOX_APP_ICON.value
        val drawer = UiScrollable(UiSelector().scrollable(true)).apply { setAsVerticalList() }
        try {
            drawer.scrollTextIntoView(appName)
        } catch (_: Throwable) {}
        return mDevice.findObject(UiSelector().text(appName)).waitForExists(waitingTimeShort)
    }

    private companion object {
        const val MAX_SHORTCUT_MENU_ATTEMPTS = 3
        const val MAX_REMOVE_ATTEMPTS = 3
        const val MAX_HOME_PAGES = 4
        const val SWIPE_STEPS = 25
        // The launcher's "Remove" drop target sits just below the status bar; drag slowly so the launcher
        // registers the long-press-and-move and surfaces the target before release.
        const val REMOVE_TARGET_Y_FRACTION = 0.08
        const val DRAG_SPEED = 1000
        const val WIDGET_STATE_POLL_INTERVAL = 250L

        // The pin-widget confirm button: "Add to home screen" on Android S+, "Add automatically" on pre-S launchers.
        val ADD_WIDGET_PROMPT_BUTTON_PATTERN: Pattern =
            Pattern.compile(".*(add to home screen|add automatically).*", Pattern.CASE_INSENSITIVE or Pattern.DOTALL)
    }
}
