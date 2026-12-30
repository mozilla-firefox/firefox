/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.activity.robots

import android.os.Build
import androidx.test.espresso.intent.Intents.intended
import androidx.test.espresso.intent.matcher.IntentMatchers
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiObject
import androidx.test.uiautomator.UiObjectNotFoundException
import androidx.test.uiautomator.UiScrollable
import androidx.test.uiautomator.UiSelector
import androidx.test.uiautomator.Until
import junit.framework.TestCase.assertTrue
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.mozilla.focus.helpers.TestHelper.appName
import org.mozilla.focus.helpers.TestHelper.mDevice
import org.mozilla.focus.helpers.TestHelper.waitingTime
import org.mozilla.focus.settings.GeneralSettingsTestTags

class SettingsGeneralMenuRobot {
    companion object {
        const val ACTION_REQUEST_ROLE = "android.app.role.action.REQUEST_ROLE"
    }

    fun verifyGeneralSettingsItems(defaultBrowserSwitchState: Boolean = false) {
        verifyThemesList()
        assertExists(languageMenuButton())
        assertExists(defaultBrowserSwitch())
        assertDefaultBrowserSwitchState(defaultBrowserSwitchState)
    }

    fun clickSetDefaultBrowser() {
        assertExists(defaultBrowserSwitch())
        defaultBrowserSwitch().click()
    }

    fun verifyAndroidDefaultAppsMenuAppears() {
        // method used to assert the default apps menu on API 24 and above
        when (Build.VERSION.SDK_INT) {
            in Build.VERSION_CODES.N..Build.VERSION_CODES.P ->
                assertTrue(
                    mDevice
                        .findObject(UiSelector().resourceId("com.android.settings:id/list"))
                        .waitForExists(waitingTime)
                )
            in Build.VERSION_CODES.Q..Build.VERSION_CODES.R -> intended(IntentMatchers.hasAction(ACTION_REQUEST_ROLE))
        }
    }

    fun selectFocusDefaultBrowser() {
        // method used to set default browser on API 30 and above
        mDevice.findObject(UiSelector().text(appName)).click()
        mDevice.findObject(UiSelector().textContains("Set as default")).click()
    }

    fun verifySwitchIsToggled(checked: Boolean) {
        assertDefaultBrowserSwitchState(checked)
    }

    fun openLanguageSelectionMenu(localizedText: String = "Language") {
        val languageButton = languageMenuButton(localizedText)
        assertExists(languageButton)
        languageButton.click()
    }

    fun verifySystemLocaleSelected(localizedText: String = "System default") {
        val languageRow = mDevice.wait(Until.findObject(By.hasChild(By.text(localizedText))), waitingTime)
        assertTrue("Language row '$localizedText' not found", languageRow != null)
        assertTrue("Language '$localizedText' is not selected", languageRow.isChecked)
    }

    fun selectLanguage(language: String) {
        // Due to scrolling issues on Compose LazyList, avoid setting a language that is under the fold.
        // see https://github.com/mozilla-mobile/focus-android/issues/7282
        languageMenu.getChildByText(UiSelector().text(language), language, true).click()
    }

    fun selectSystemDefault() {
        languageMenu.scrollToBeginning(2)
        languageMenu.getChild(UiSelector().index(0)).click()
    }

    fun verifyThemesList() {
        assertExists(darkThemeToggle())
        assertExists(lightThemeToggle())
        assertExists(deviceThemeToggle())
        assertTrue("Follow device theme is not selected", deviceThemeToggle().isChecked)
    }

    fun verifyThemeApplied(isDarkTheme: Boolean = false, isLightTheme: Boolean = false, getThemeState: Boolean) {
        when {
            // getUiTheme() returns true if dark is applied
            isDarkTheme -> assertTrue("Dark theme not applied", getThemeState)
            // getUiTheme() returns false if light is applied
            isLightTheme -> assertFalse("Light theme not applied", getThemeState)
        }
    }

    fun selectDarkTheme() = selectTheme(darkThemeToggle())

    fun selectLightTheme() = selectTheme(lightThemeToggle())

    fun selectDeviceTheme() = selectTheme(deviceThemeToggle())

    class Transition {
        // add here transitions to other robot classes
    }
}

private fun assertExists(uiObject: UiObject) {
    assertTrue("$uiObject not found", uiObject.waitForExists(waitingTime))
}

private const val THEME_POLL_INTERVAL_MS = 100L

/** Selecting a theme recreates the activity, so wait for the screen to settle before and after the click. */
private fun selectTheme(themeToggle: UiObject) {
    mDevice.waitForIdle()
    assertExists(themeToggle)
    themeToggle.click()
    mDevice.waitForIdle()
    assertTrue("$themeToggle was not selected", waitUntilChecked(themeToggle))
}

private fun waitUntilChecked(uiObject: UiObject): Boolean {
    val deadline = System.currentTimeMillis() + waitingTime
    while (System.currentTimeMillis() < deadline) {
        try {
            if (uiObject.isChecked) {
                return true
            }
        } catch (_: UiObjectNotFoundException) {
            // The screen is being recreated.
        }
        Thread.sleep(THEME_POLL_INTERVAL_MS)
    }
    return false
}

private fun defaultBrowserSwitch() =
    composeRow(GeneralSettingsTestTags.DEFAULT_BROWSER, "Make $appName default browser")

private fun assertDefaultBrowserSwitchState(enabled: Boolean) {
    val defaultBrowserSwitch = defaultBrowserSwitch()
    assertExists(defaultBrowserSwitch)
    assertEquals("Default browser switch state", enabled, defaultBrowserSwitch.isChecked)
}

private fun languageMenuButton(localizedText: String = "Language") =
    composeRow(GeneralSettingsTestTags.LANGUAGE, localizedText)

/** Finds a Compose settings row by its test tag and checks that it shows [text]. */
private fun composeRow(testTag: String, text: String): UiObject {
    val row = mDevice.findObject(UiSelector().resourceId(testTag))
    assertTrue("Row '$testTag' not found", row.waitForExists(waitingTime))
    assertTrue(
        "Row '$testTag' does not show '$text'",
        row.getChild(UiSelector().textContains(text)).waitForExists(waitingTime),
    )
    return row
}

private val languageMenu = UiScrollable(UiSelector().scrollable(true))

private fun darkThemeToggle() = mDevice.findObject(UiSelector().resourceId(GeneralSettingsTestTags.THEME_DARK))

private fun lightThemeToggle() = mDevice.findObject(UiSelector().resourceId(GeneralSettingsTestTags.THEME_LIGHT))

private fun deviceThemeToggle() =
    mDevice.findObject(UiSelector().resourceId(GeneralSettingsTestTags.THEME_FOLLOW_DEVICE))
