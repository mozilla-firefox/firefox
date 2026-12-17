/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.activity.robots

import androidx.test.uiautomator.UiObject
import androidx.test.uiautomator.UiSelector
import junit.framework.TestCase.assertTrue
import org.junit.Assert.assertEquals
import org.mozilla.focus.R
import org.mozilla.focus.helpers.TestHelper.getStringResource
import org.mozilla.focus.helpers.TestHelper.mDevice
import org.mozilla.focus.helpers.TestHelper.waitingTime
import org.mozilla.focus.settings.advanced.AdvancedSettingsTestTags

class SettingsAdvancedMenuRobot {
    fun verifyAdvancedSettingsItems() {
        assertExists(developerToolsHeading())
        assertSwitchState(remoteDebuggingSwitch(), false)
        assertSwitchState(openLinksInAppsButton(), false)
    }

    fun verifyOpenLinksInAppsSwitchState(enabled: Boolean) = assertSwitchState(openLinksInAppsButton(), enabled)

    fun clickOpenLinksInAppsSwitch() {
        openLinksInAppsButton().click()
    }

    class Transition {
        fun goBackToSettings(interact: SettingsRobot.() -> Unit): SettingsRobot.Transition {
            mDevice.pressBack()
            SettingsRobot().interact()
            return SettingsRobot.Transition()
        }
    }
}

private fun assertExists(uiObject: UiObject) {
    assertTrue("${uiObject.selector} not found", uiObject.waitForExists(waitingTime))
}

private fun assertSwitchState(switch: UiObject, enabled: Boolean) {
    assertEquals("${switch.selector} state", enabled, switch.isChecked)
}

private fun openLinksInAppsButton() =
    composeRow(AdvancedSettingsTestTags.OPEN_LINKS_IN_APPS, getStringResource(R.string.preferences_open_links_in_apps))

private fun developerToolsHeading() =
    mDevice.findObject(UiSelector().text(getStringResource(R.string.preference_advanced_summary)))

private fun remoteDebuggingSwitch() =
    composeRow(AdvancedSettingsTestTags.REMOTE_DEBUGGING, getStringResource(R.string.preference_remote_debugging))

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
