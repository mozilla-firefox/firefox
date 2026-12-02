/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.robots

import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.os.Build.VERSION.SDK_INT
import android.util.Log
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiObject
import androidx.test.uiautomator.UiScrollable
import androidx.test.uiautomator.UiSelector
import androidx.test.uiautomator.Until
import kotlin.AssertionError
import org.mozilla.fenix.R
import org.mozilla.fenix.helpers.Constants.RETRY_COUNT
import org.mozilla.fenix.helpers.Constants.TAG
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.helpers.MatcherHelper.assertUIObjectExists
import org.mozilla.fenix.helpers.MatcherHelper.assertUIObjectIsGone
import org.mozilla.fenix.helpers.MatcherHelper.itemContainingText
import org.mozilla.fenix.helpers.MatcherHelper.itemWithDescription
import org.mozilla.fenix.helpers.MatcherHelper.itemWithResIdContainingText
import org.mozilla.fenix.helpers.MatcherHelper.itemWithText
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTime
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTimeShort
import org.mozilla.fenix.helpers.TestHelper
import org.mozilla.fenix.helpers.TestHelper.appName
import org.mozilla.fenix.helpers.TestHelper.mDevice
import org.mozilla.fenix.helpers.TestHelper.packageName

class NotificationRobot {

    fun verifySystemNotificationExists(notificationMessage: String) {
        val notification = UiSelector().text(notificationMessage)
        var notificationFound = mDevice.findObject(notification).waitForExists(waitingTime)

        while (!notificationFound) {
            Log.i(
                TAG,
                "verifySystemNotificationExists: Waiting for $waitingTime ms for notification: $notification to exist",
            )
            scrollToEnd()
            notificationFound = mDevice.findObject(notification).waitForExists(waitingTime)
            Log.i(
                TAG,
                "verifySystemNotificationExists: Waited for $waitingTime ms for notification: $notification to exist",
            )
        }

        assertUIObjectExists(itemWithText(notificationMessage))
    }

    fun clearNotifications() {
        if (clearButton().exists()) {
            Log.i(TAG, "clearNotifications:The clear notifications button exists")
            Log.i(TAG, "clearNotifications: Trying to click the clear notifications button")
            clearButton().click()
            Log.i(TAG, "clearNotifications: Clicked the clear notifications button")
        } else {
            scrollToEnd()
            if (clearButton().exists()) {
                Log.i(TAG, "clearNotifications:The clear notifications button exists")
                Log.i(TAG, "clearNotifications: Trying to click the clear notifications button")
                clearButton().click()
                Log.i(TAG, "clearNotifications: Clicked the clear notifications button")
            } else if (notificationTray().exists()) {
                Log.i(TAG, "clearNotifications: The notifications tray is still displayed")
                Log.i(TAG, "clearNotifications: Trying to click device back button")
                mDevice.pressBack()
                Log.i(TAG, "clearNotifications: Clicked device back button")
            }
        }
    }

    fun cancelAllShownNotifications() {
        Log.i(TAG, "cancelAllShownNotifications: Trying to cancel all system notifications")
        cancelAll()
        Log.i(TAG, "cancelAllShownNotifications: Canceled all system notifications")
    }

    fun verifySystemNotificationDoesNotExist(notificationMessage: String) {
        mDevice.waitForWindowUpdate(packageName, waitingTime)
        assertUIObjectIsGone(itemContainingText(notificationMessage), waitingTime = waitingTime)
    }

    fun verifyPrivateTabsNotification() {
        if (SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            // For API 34+ the notification is slightly different
            verifySystemNotificationExists(getStringResource(R.string.notification_erase_title_android_14))
            verifySystemNotificationExists(getStringResource(R.string.notification_erase_text_android_14))
        } else {
            verifySystemNotificationExists("$appName (Private)")
            verifySystemNotificationExists("Close private tabs")
        }
    }

    fun clickMediaNotificationControlButton(action: String) {
        Log.i(
            TAG,
            "clickMediaNotificationControlButton: Waiting for $waitingTime ms for the system media control button: $action to exist",
        )
        mediaSystemNotificationButton(action).waitForExists(waitingTime)
        Log.i(
            TAG,
            "clickMediaNotificationControlButton: Waited for $waitingTime ms for the system media control button: $action to exist",
        )
        Log.i(TAG, "clickMediaNotificationControlButton: Trying to click the system media control button: $action")
        mediaSystemNotificationButton(action).click()
        Log.i(TAG, "clickMediaNotificationControlButton: Clicked the system media control button: $action")
    }

    fun clickDownloadNotificationControlButton(action: String) {
        for (i in 1..RETRY_COUNT) {
            Log.i(TAG, "clickDownloadNotificationControlButton: Started try #$i")
            try {
                assertUIObjectExists(downloadSystemNotificationButton(action))
                Log.i(
                    TAG,
                    "clickDownloadNotificationControlButton: Trying to click the download system notification: $action button and wait for $waitingTimeShort ms for a new window",
                )
                downloadSystemNotificationButton(action).clickAndWaitForNewWindow(waitingTimeShort)
                Log.i(
                    TAG,
                    "clickDownloadNotificationControlButton: Clicked the download system notification: $action button and waited for $waitingTimeShort ms for a new window",
                )
                assertUIObjectExists(
                    downloadSystemNotificationButton(action),
                    exists = false,
                )

                break
            } catch (e: AssertionError) {
                Log.i(TAG, "clickDownloadNotificationControlButton: AssertionError caught, executing fallback methods")
                if (i == RETRY_COUNT) {
                    throw e
                }
                Log.i(
                    TAG,
                    "clickDownloadNotificationControlButton: Waiting for $waitingTimeShort ms for $packageName window to be updated",
                )
                mDevice.waitForWindowUpdate(packageName, waitingTimeShort)
                Log.i(
                    TAG,
                    "clickDownloadNotificationControlButton: Waited for $waitingTimeShort ms for $packageName window to be updated",
                )
            }
        }
    }

    fun verifyMediaSystemNotificationButtonState(action: String) =
        assertUIObjectExists(mediaSystemNotificationButton(action))

    fun expandNotificationMessage(notificationItem: String = "") {
        if (SDK_INT == Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            Log.i(
                TAG,
                "expandNotificationMessage: Trying to expand notification: $notificationItem using a swipe down action",
            )
            mDevice
                .findObject(
                    UiSelector()
                        .resourceId("android:id/status_bar_latest_event_content")
                        .childSelector(UiSelector().resourceId("android:id/notification_headerless_view_row"))
                        .childSelector(UiSelector().resourceId("android:id/notification_headerless_view_column"))
                        .childSelector(UiSelector().resourceId("android:id/notification_top_line"))
                        .childSelector(UiSelector().textContains(notificationItem))
                )
                .swipeDown(10)
            Log.i(TAG, "expandNotificationMessage: Expanded notification: $notificationItem using a swipe down action")
        } else {
            verifySystemNotificationExists(appName)
            while (!notificationHeader().exists()) {
                Log.i(TAG, "expandNotificationMessage: Waiting for $appName notification to exist")
                scrollToEnd()
            }
            // expand the notification
            Log.i(TAG, "expandNotificationMessage: Trying to click $appName notification")
            notificationHeader().click()
            Log.i(TAG, "expandNotificationMessage: Clicked $appName notification")

            // double check if notification actions are viewable by checking for action existence; otherwise scroll
            // again
            while (!mDevice.findObject(UiSelector().resourceId("android:id/action0")).exists()) {
                Log.i(TAG, "expandNotificationMessage: App notification action buttons do not exist")
                scrollToEnd()
            }
        }
    }

    fun expandMultipleDownloadNotification(notificationItem: String) {
        Log.i(
            TAG,
            "expandMultipleDownloadNotification: Trying to expand notification: $notificationItem using a swipe down action",
        )
        itemWithResIdContainingText("com.android.systemui:id/notification_title", notificationItem).swipeDown(10)
        Log.i(
            TAG,
            "expandMultipleDownloadNotification: Expanded notification: $notificationItem using a swipe down action",
        )
    }

    // Performs swipe action on download system notifications
    fun swipeDownloadNotification(
        composeTestRule: ComposeTestRule,
        direction: String,
        shouldDismissNotification: Boolean,
        canExpandNotification: Boolean = true,
        notificationItem: String = "",
    ) {
        // In case it fails, retry max 3x the swipe action on download system notifications
        for (i in 1..RETRY_COUNT) {
            Log.i(TAG, "swipeDownloadNotification: Started try #$i")
            try {
                if (SDK_INT == Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    expandNotificationMessage(notificationItem)
                    assertUIObjectExists(itemContainingText(appName), waitingTime = waitingTimeShort)
                }

                var retries = 0
                while (itemContainingText(appName).exists() && retries++ < 3) {
                    Log.i(
                        TAG,
                        "swipeDownloadNotification: Started try #$retries to swipe $direction the download notification",
                    )
                    // Swipe left the download system notification
                    if (direction == "Left") {
                        itemContainingText(appName).also {
                            Log.i(
                                TAG,
                                "swipeDownloadNotification: Waiting for $waitingTime ms for $appName notification to exist",
                            )
                            it.waitForExists(waitingTime)
                            Log.i(
                                TAG,
                                "swipeDownloadNotification: Waited for $waitingTime ms for $appName notification to exist",
                            )
                            Log.i(
                                TAG,
                                "swipeDownloadNotification: Trying to perform swipe left action on $appName notification",
                            )
                            it.swipeLeft(3)
                            Log.i(
                                TAG,
                                "swipeDownloadNotification: Performed swipe left action on $appName notification",
                            )
                        }
                    } else {
                        // Swipe right the download system notification
                        itemContainingText(appName).also {
                            Log.i(
                                TAG,
                                "swipeDownloadNotification: Waiting for $waitingTime ms for $appName notification to exist",
                            )
                            it.waitForExists(waitingTime)
                            Log.i(
                                TAG,
                                "swipeDownloadNotification: Waited for $waitingTime ms for $appName notification to exist",
                            )
                            Log.i(
                                TAG,
                                "swipeDownloadNotification: Trying to perform swipe right action on $appName notification",
                            )
                            it.swipeRight(3)
                            Log.i(
                                TAG,
                                "swipeDownloadNotification: Performed swipe right action on $appName notification",
                            )
                        }
                    }
                }
                // Not all download related system notifications can be dismissed
                if (shouldDismissNotification) {
                    if (SDK_INT == Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                        Log.i(
                            TAG,
                            "swipeDownloadNotification: $notificationItem notification can be dismissed: $shouldDismissNotification",
                        )
                        assertUIObjectIsGone(itemContainingText(notificationItem), waitingTime = waitingTimeShort)
                        assertUIObjectExists(itemContainingText(notificationItem), exists = false)
                    } else {
                        Log.i(
                            TAG,
                            "swipeDownloadNotification: $appName notification can be dismissed: $shouldDismissNotification",
                        )
                        assertUIObjectExists(itemContainingText(appName), exists = false)
                    }
                } else {
                    if (SDK_INT == Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                        Log.i(
                            TAG,
                            "swipeDownloadNotification: $notificationItem notification can't be dismissed: $shouldDismissNotification",
                        )
                        assertUIObjectExists(itemContainingText(appName), exists = false)
                        assertUIObjectExists(itemContainingText(notificationItem))
                    } else {
                        Log.i(
                            TAG,
                            "swipeDownloadNotification: $appName notification can't be dismissed: $shouldDismissNotification",
                        )
                        assertUIObjectExists(itemContainingText(appName))
                    }
                }

                break
            } catch (e: Throwable) {
                Log.i(TAG, "swipeDownloadNotification: AssertionError caught, executing fallback methods")
                if (i == RETRY_COUNT) {
                    throw e
                } else {
                    notificationShade {}
                        .closeNotificationTray(composeTestRule) {}
                        .openNotificationShade {
                            // The download complete system notification can't be expanded
                            if (canExpandNotification) {
                                Log.i(
                                    TAG,
                                    "swipeDownloadNotification: $appName notification can be expanded: $canExpandNotification",
                                )
                                if (SDK_INT != Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                                    verifySystemNotificationExists(appName)
                                    expandNotificationMessage()
                                }
                            } else {
                                Log.i(
                                    TAG,
                                    "swipeDownloadNotification: $appName notification can't be expanded: $canExpandNotification",
                                )
                                // Using the download completed system notification summary to bring in to view an
                                // properly verify it
                                verifySystemNotificationExists("Download completed")
                            }
                        }
                }
            }
        }
    }

    fun clickNotification(notificationMessage: String) {
        Log.i(TAG, "clickNotification: Waiting for $waitingTime ms for $notificationMessage notification to exist")
        val notification =
            mDevice.wait(Until.findObject(By.text(notificationMessage)), waitingTime)
                ?: throw AssertionError("Notification \"$notificationMessage\" not found after $waitingTime ms")
        Log.i(TAG, "clickNotification: Waited for $waitingTime ms for $notificationMessage notification to exist")
        Log.i(
            TAG,
            "clickNotification: Trying to click the $notificationMessage notification and wait for $waitingTimeShort ms for a new window",
        )
        notification.clickAndWait(Until.newWindow(), waitingTimeShort)
        Log.i(
            TAG,
            "clickNotification: Clicked the $notificationMessage notification and waited for $waitingTimeShort ms for a new window",
        )
    }

    class Transition {

        fun clickClosePrivateTabsNotification(
            composeTestRule: ComposeTestRule,
            interact: HomeScreenRobot.() -> Unit,
        ): HomeScreenRobot.Transition {
            try {
                assertUIObjectExists(closePrivateTabsNotification())
            } catch (e: AssertionError) {
                Log.i(
                    TAG,
                    "clickClosePrivateTabsNotification: Trying to perform fling action to the end of the notification tray",
                )
                notificationTray().flingToEnd(1)
                Log.i(
                    TAG,
                    "clickClosePrivateTabsNotification: Performed fling action to the end of the notification tray",
                )
            }
            Log.i(TAG, "clickClosePrivateTabsNotification: Trying to click the close private tabs notification")
            closePrivateTabsNotification().click()
            Log.i(TAG, "clickClosePrivateTabsNotification: Clicked the close private tabs notification")

            HomeScreenRobot(composeTestRule).interact()
            return HomeScreenRobot.Transition(composeTestRule)
        }

        fun closeNotificationTray(
            composeTestRule: ComposeTestRule,
            interact: BrowserRobot.() -> Unit,
        ): BrowserRobot.Transition {
            Log.i(TAG, "closeNotificationTray: Trying to click device back button")
            mDevice.pressBack()
            Log.i(TAG, "closeNotificationTray: Clicked device back button")

            BrowserRobot(composeTestRule).interact()
            return BrowserRobot.Transition(composeTestRule)
        }
    }
}

fun notificationShade(interact: NotificationRobot.() -> Unit): NotificationRobot.Transition {
    NotificationRobot().interact()
    return NotificationRobot.Transition()
}

private fun closePrivateTabsNotification(): UiObject {
    return if (SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        // For API 34+ the notification is slightly different
        mDevice.findObject(UiSelector().text(getStringResource(R.string.notification_erase_title_android_14)))
    } else {
        mDevice.findObject(UiSelector().text("Close private tabs"))
    }
}

private fun downloadSystemNotificationButton(action: String) =
    mDevice.findObject(UiSelector().resourceId("android:id/action0").textContains(action))

private fun mediaSystemNotificationButton(action: String) = itemWithDescription(action)

private fun notificationTray() =
    UiScrollable(UiSelector().resourceId("com.android.systemui:id/notification_stack_scroller")).setAsVerticalList()

private fun notificationHeader() = mDevice.findObject(UiSelector().resourceId("android:id/app_name_text").text(appName))

private fun scrollToEnd() {
    Log.i(TAG, "scrollToEnd: Trying to perform scroll to the end of the notification tray action")
    notificationTray().scrollToEnd(1)
    Log.i(TAG, "scrollToEnd: Performed scroll to the end of the notification tray action")
}

private fun clearButton() = mDevice.findObject(UiSelector().resourceId("com.android.systemui:id/dismiss_text"))

private fun cancelAll() {
    val notificationManager: NotificationManager =
        TestHelper.appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    notificationManager.cancelAll()
}
