/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.activity.robots

import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.ViewMatchers.isDisplayed
import androidx.test.espresso.matcher.ViewMatchers.withText
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.UiObject
import androidx.test.uiautomator.UiSelector
import junit.framework.TestCase.assertTrue
import mozilla.components.support.utils.ext.packageManagerCompatHelper
import org.mozilla.focus.R
import org.mozilla.focus.helpers.TestHelper.appName
import org.mozilla.focus.helpers.TestHelper.getStringResource
import org.mozilla.focus.helpers.TestHelper.mDevice
import org.mozilla.focus.helpers.TestHelper.packageName
import org.mozilla.focus.helpers.TestHelper.waitingTime
import org.mozilla.focus.idlingResources.SessionLoadedIdlingResource
import org.mozilla.focus.settings.MozillaSettingsTestTags

class SettingsMozillaMenuRobot {

    private lateinit var sessionLoadedIdlingResource: SessionLoadedIdlingResource

    fun verifyMozillaMenuItems() {
        assertExists(aboutFocusPageLink)
        assertExists(helpPageLink)
        assertExists(termsOfUseLink)
        assertExists(privacyNoticeLink)
        assertExists(licenseInfo)
        assertExists(librariesUsedLink)
        assertExists(crashReportsLink)
    }

    fun verifyVersionNumbers() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val packageInfo = context.packageManagerCompatHelper.getPackageInfoCompat(context.packageName, 0)
        val versionName = packageInfo.versionName ?: ""
        val gvBuildId = org.mozilla.geckoview.BuildConfig.MOZ_APP_BUILDID
        val gvVersion = org.mozilla.geckoview.BuildConfig.MOZ_APP_VERSION

        sessionLoadedIdlingResource = SessionLoadedIdlingResource()

        runWithIdleRes(sessionLoadedIdlingResource) {
            assertTrue(
                "Expected app version number not found",
                mDevice.findObject(UiSelector().textContains(versionName)).waitForExists(waitingTime),
            )

            assertTrue(
                "Expected GV version not found",
                mDevice.findObject(UiSelector().textContains(gvVersion)).waitForExists(waitingTime),
            )

            assertTrue(
                "Expected GV build ID not found",
                mDevice.findObject(UiSelector().textContains(gvBuildId)).waitForExists(waitingTime),
            )
        }
    }

    fun verifyLibrariesUsedTitle() {
        librariesUsedTitle.check(matches(isDisplayed()))
    }

    fun verifyTheLibrariesListNotEmpty() {
        val librariesList = mDevice.findObject(UiSelector().resourceId("$packageName:id/about_libraries_listview"))
        assertTrue(
            "Libraries list is empty",
            librariesList.childCount > 10,
        )
    }

    class Transition {
        fun openAboutPage(interact: SettingsMozillaMenuRobot.() -> Unit): Transition {
            aboutFocusPageLink.waitAndClick()

            SettingsMozillaMenuRobot().interact()
            return Transition()
        }

        fun openAboutPageLearnMoreLink(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            mDevice.findObject(UiSelector().text("Learn more")).click()

            BrowserRobot().interact()
            return BrowserRobot.Transition()
        }

        fun openTermsOfUsePage(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            termsOfUseLink.waitAndClick()

            BrowserRobot().interact()
            return BrowserRobot.Transition()
        }

        fun openLicenseInformation(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            licenseInfo.waitAndClick()

            BrowserRobot().interact()
            return BrowserRobot.Transition()
        }

        fun openLibrariesUsedPage(interact: SettingsMozillaMenuRobot.() -> Unit): BrowserRobot.Transition {
            librariesUsedLink.waitAndClick()

            SettingsMozillaMenuRobot().interact()
            return BrowserRobot.Transition()
        }

        fun openPrivacyNotice(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            privacyNoticeLink.waitAndClick()

            BrowserRobot().interact()
            return BrowserRobot.Transition()
        }

        fun openHelpLink(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            helpPageLink.waitAndClick()

            BrowserRobot().interact()
            return BrowserRobot.Transition()
        }
    }
}

private fun mozillaSettingsRow(testTag: String, text: String) =
    mDevice.findObject(UiSelector().resourceId(testTag).childSelector(UiSelector().textContains(text)))

private fun assertExists(uiObject: UiObject) {
    assertTrue("${uiObject.selector} not found", uiObject.waitForExists(waitingTime))
}

private fun UiObject.waitAndClick() {
    assertExists(this)
    click()
}

private val aboutFocusPageLink = mozillaSettingsRow(MozillaSettingsTestTags.ABOUT, "About $appName")

private val helpPageLink = mozillaSettingsRow(MozillaSettingsTestTags.HELP, "Help")

private val termsOfUseLink =
    mozillaSettingsRow(MozillaSettingsTestTags.TERMS_OF_USE, getStringResource(R.string.menu_terms_of_use))

private val privacyNoticeLink = mozillaSettingsRow(MozillaSettingsTestTags.PRIVACY_NOTICE, "Privacy Notice")

private val licenseInfo = mozillaSettingsRow(MozillaSettingsTestTags.LICENSING_INFO, "Licensing information")

private val librariesUsedLink = mozillaSettingsRow(MozillaSettingsTestTags.LIBRARIES_WE_USE, "Libraries that we use")

private val crashReportsLink =
    mozillaSettingsRow(MozillaSettingsTestTags.CRASH_REPORTS, getStringResource(R.string.preference_crashes))

private val librariesUsedTitle = onView(withText("$appName | OSS Libraries"))
