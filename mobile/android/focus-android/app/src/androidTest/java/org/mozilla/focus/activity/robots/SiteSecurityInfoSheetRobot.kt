/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
package org.mozilla.focus.activity.robots

import androidx.test.uiautomator.UiSelector
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.mozilla.focus.helpers.TestHelper.mDevice
import org.mozilla.focus.helpers.TestHelper.waitingTime
import org.mozilla.focus.settings.privacy.TrackingProtectionPanelTestTags

class SiteSecurityInfoSheetRobot {

    fun verifySiteConnectionInfoIsSecure(isSecure: Boolean) {
        assertTrue(site_identity_title.waitForExists(waitingTime))
        assertTrue(site_identity_Icon.exists())
        // Secure pages show a "Secure connection" link to the certificate details instead of the connection row.
        if (isSecure) {
            assertTrue(secure_connection_link.exists())
            assertTrue(secure_connection_link_text.exists())
            assertFalse(site_security_info.exists())
        } else {
            assertTrue(site_security_info.exists())
            assertTrue(site_security_info_not_secure_text.exists())
            assertFalse(secure_connection_link.exists())
        }
    }

    fun verifyTrackingProtectionIsEnabled(enabled: Boolean) {
        assertTrue(trackingProtectionSwitch.waitForExists(waitingTime))
        assertTrue(trackingProtectionSwitchTitle.exists())
        assertEquals(enabled, trackingProtectionSwitch.isChecked)
    }

    class Transition {
        fun closeSecurityInfoSheet(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            mDevice.pressBack()

            BrowserRobot().interact()
            return BrowserRobot.Transition()
        }

        fun clickTrackingProtectionSwitch(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            trackingProtectionSwitch.waitForExists(waitingTime)
            trackingProtectionSwitch.click()

            BrowserRobot().interact()
            return BrowserRobot.Transition()
        }
    }
}

private fun byTag(tag: String) = UiSelector().resourceId(tag)

private val site_security_info = mDevice.findObject(byTag(TrackingProtectionPanelTestTags.SECURITY_INFO))

private val site_security_info_not_secure_text =
    mDevice.findObject(
        byTag(TrackingProtectionPanelTestTags.SECURITY_INFO)
            .childSelector(UiSelector().text("Connection is not secure"))
    )

private val secure_connection_link = mDevice.findObject(byTag(TrackingProtectionPanelTestTags.SECURE_CONNECTION_LINK))

private val secure_connection_link_text =
    mDevice.findObject(
        byTag(TrackingProtectionPanelTestTags.SECURE_CONNECTION_LINK)
            .childSelector(UiSelector().text("Secure connection"))
    )

private val site_identity_title = mDevice.findObject(byTag(TrackingProtectionPanelTestTags.SITE_TITLE))

private val site_identity_Icon = mDevice.findObject(byTag(TrackingProtectionPanelTestTags.SITE_FAVICON))

private val trackingProtectionSwitch = mDevice.findObject(byTag(TrackingProtectionPanelTestTags.ENHANCED_TRACKING))

private val trackingProtectionSwitchTitle =
    mDevice.findObject(
        byTag(TrackingProtectionPanelTestTags.ENHANCED_TRACKING)
            .childSelector(UiSelector().text("Enhanced Tracking Protection"))
    )
