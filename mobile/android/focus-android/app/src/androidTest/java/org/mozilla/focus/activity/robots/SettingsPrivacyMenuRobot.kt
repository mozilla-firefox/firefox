/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.activity.robots

import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.Espresso.openActionBarOverflowOrOptionsMenu
import androidx.test.espresso.action.ViewActions.click
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.ViewMatchers.withId
import androidx.test.espresso.matcher.ViewMatchers.withText
import androidx.test.uiautomator.UiObject
import androidx.test.uiautomator.UiScrollable
import androidx.test.uiautomator.UiSelector
import org.hamcrest.CoreMatchers.containsString
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.mozilla.focus.R
import org.mozilla.focus.helpers.TestHelper.getStringResource
import org.mozilla.focus.helpers.TestHelper.getTargetContext
import org.mozilla.focus.helpers.TestHelper.mDevice
import org.mozilla.focus.helpers.TestHelper.packageName
import org.mozilla.focus.helpers.TestHelper.waitingTime
import org.mozilla.focus.helpers.TestHelper.waitingTimeShort
import org.mozilla.focus.settings.privacy.PrivacySecuritySettingsTestTags

class SettingsPrivacyMenuRobot {

    fun verifyPrivacySettingsItems() {
        privacySettingsList().waitForExists(waitingTime)
        assertAdTrackersBlockSwitchState()
        assertAnalyticTrackersBlockSwitchState()
        assertSocialTrackersBlockSwitchState()
        assertOtherContentTrackersBlockSwitchState()
        assertBlockWebFontsSwitchState()
        assertBlockJavaScriptSwitchState()
        verifyCookiesAndSiteDataSection()
        verifyExceptionsListDisabled()
        assertUseFingerprintSwitchState()
        assertStealthModeSwitchState()
        assertSafeBrowsingSwitchState()
        assertHttpsOnlyModeSwitchState()
        if (packageName != "org.mozilla.focus.debug") {
            assertSendDataSwitchState(true)
        } else {
            assertSendDataSwitchState()
        }
    }

    fun verifyCookiesAndSiteDataSection() {
        privacySettingsList().waitForExists(waitingTime)
        assertTrue("Cookies and Site Data section not shown", cookiesAndSiteDataSection().exists())
        blockCookiesMenuButton()
        blockCookiesDefaultOption()
        sitePermissions()
    }

    fun verifyBlockCookiesPrompt() {
        assertTrue("Block cookies prompt not shown", blockCookiesPromptHeading().waitForExists(waitingTimeShort))
        blockCookiesYesPleaseOption()
        block3rdPartyCookiesOnlyOption()
        block3rdPartyTrackerCookiesOnlyOption()
        blockCrossSiteCookiesOption()
        noThanksOption()
        assertTrue("Cancel button not shown", cancelBlockCookiesPrompt().waitForExists(waitingTimeShort))
    }

    fun verifyBlockAdTrackersEnabled(enabled: Boolean) = assertSwitchState(adTrackersBlockSwitch(), enabled)

    fun verifyBlockAnalyticTrackersEnabled(enabled: Boolean) = assertSwitchState(analyticTrackersBlockSwitch(), enabled)

    fun verifyBlockSocialTrackersEnabled(enabled: Boolean) = assertSwitchState(socialTrackersBlockSwitch(), enabled)

    fun verifyBlockOtherTrackersEnabled(shouldBeEnabled: Boolean) =
        assertSwitchState(otherContentTrackersBlockSwitch(), shouldBeEnabled)

    fun clickAdTrackersBlockSwitch() {
        adTrackersBlockSwitch().click()
    }

    fun clickAnalyticsTrackersBlockSwitch() {
        analyticTrackersBlockSwitch().click()
    }

    fun clickSocialTrackersBlockSwitch() {
        socialTrackersBlockSwitch().click()
    }

    fun clickOtherContentTrackersBlockSwitch() {
        otherContentTrackersBlockSwitch().click()
    }

    fun clickBlockCookies() = blockCookiesMenuButton().click()

    fun clickCancelBlockCookiesPrompt() {
        cancelBlockCookiesPrompt().click()
        mDevice.waitForIdle(waitingTimeShort)
    }

    fun clickYesPleaseOption() = blockCookiesYesPleaseOption().click()

    fun clickBlockThirdPartyCookiesOnly() = block3rdPartyCookiesOnlyOption().click()

    fun switchSafeBrowsingToggle() {
        safeBrowsingSwitch().click()
    }

    fun verifyExceptionsListDisabled() {
        assertFalse("Exceptions row is enabled", exceptionsList().isEnabled)
    }

    fun openExceptionsList() {
        exceptionsList()
        val exceptions =
            mDevice.findObject(UiSelector().resourceId(PrivacySecuritySettingsTestTags.EXCEPTIONS).enabled(true))
        assertTrue("Exceptions row is not enabled", exceptions.waitForExists(waitingTime))
        exceptions.click()
    }

    fun verifyExceptionURL(url: String) {
        waitForExceptionsList()
        onView(withId(R.id.domainView)).check(matches(withText(containsString(url))))
    }

    fun removeException() {
        // The overflow menu only shows "Remove", and so only exists, once the exceptions are loaded.
        waitForExceptionsList()
        openActionBarOverflowOrOptionsMenu(getTargetContext)
        onView(withText("Remove")).perform(click())
        onView(withId(R.id.checkbox)).perform(click())
        onView(withId(R.id.remove)).perform(click())
    }

    fun removeAllExceptions() {
        onView(withId(R.id.removeAllExceptions)).perform(click())
    }

    class Transition {
        fun goBackToSettings(interact: SettingsRobot.() -> Unit): SettingsRobot.Transition {
            mDevice.pressBack()

            SettingsRobot().interact()
            return SettingsRobot.Transition()
        }

        fun clickSitePermissionsSettings(
            interact: SettingsSitePermissionsRobot.() -> Unit
        ): SettingsSitePermissionsRobot.Transition {
            sitePermissions().click()

            SettingsSitePermissionsRobot().interact()
            return SettingsSitePermissionsRobot.Transition()
        }
    }
}

private const val MAX_SCROLL_SWIPES = 5

private fun waitForExceptionsList() {
    assertTrue(
        "Exceptions list not shown",
        mDevice.findObject(UiSelector().resourceId("$packageName:id/domainView")).waitForExists(waitingTime),
    )
}

private fun privacySettingsList() = UiScrollable(UiSelector().resourceId(PrivacySecuritySettingsTestTags.LIST))

/** Scrolls the privacy settings row with [testTag] into view and checks that it shows [text]. */
private fun privacyRow(testTag: String, text: String): UiObject {
    val list = privacySettingsList()
    assertTrue("Privacy settings list not found", list.waitForExists(waitingTime))
    list.scrollIntoView(UiSelector().resourceId(testTag))
    list.scrollIntoView(UiSelector().textContains(text))
    return composeRow(testTag, text)
}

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

private fun assertSwitchState(row: UiObject, expected: Boolean) {
    assertEquals("Switch state of $row", expected, row.isChecked)
}

private fun adTrackersBlockSwitch() = privacyRow(PrivacySecuritySettingsTestTags.BLOCK_ADS, "Block ad trackers")

private fun assertAdTrackersBlockSwitchState(enabled: Boolean = true) =
    assertSwitchState(adTrackersBlockSwitch(), enabled)

private fun analyticTrackersBlockSwitch() =
    privacyRow(
        PrivacySecuritySettingsTestTags.BLOCK_ANALYTICS,
        getStringResource(R.string.preference_privacy_block_analytics),
    )

private fun assertAnalyticTrackersBlockSwitchState(enabled: Boolean = true) =
    assertSwitchState(analyticTrackersBlockSwitch(), enabled)

private fun socialTrackersBlockSwitch() =
    privacyRow(
        PrivacySecuritySettingsTestTags.BLOCK_SOCIAL,
        getStringResource(R.string.preference_privacy_block_social),
    )

private fun assertSocialTrackersBlockSwitchState(enabled: Boolean = true) =
    assertSwitchState(socialTrackersBlockSwitch(), enabled)

private fun otherContentTrackersBlockSwitch() =
    privacyRow(
        PrivacySecuritySettingsTestTags.BLOCK_OTHER,
        getStringResource(R.string.preference_privacy_block_content),
    )

private fun assertOtherContentTrackersBlockSwitchState(enabled: Boolean = false) =
    assertSwitchState(otherContentTrackersBlockSwitch(), enabled)

private fun blockWebFontsSwitch() =
    privacyRow(
        PrivacySecuritySettingsTestTags.BLOCK_WEB_FONTS,
        getStringResource(R.string.preference_performance_block_webfonts),
    )

private fun assertBlockWebFontsSwitchState(enabled: Boolean = false) = assertSwitchState(blockWebFontsSwitch(), enabled)

private fun blockJavaScriptSwitch() =
    privacyRow(
        PrivacySecuritySettingsTestTags.BLOCK_JAVASCRIPT,
        getStringResource(R.string.preference_performance_block_javascript),
    )

private fun assertBlockJavaScriptSwitchState(enabled: Boolean = false) =
    assertSwitchState(blockJavaScriptSwitch(), enabled)

private fun cookiesAndSiteDataSection(): UiObject {
    privacySettingsList().scrollTextIntoView("Cookies and Site Data")
    return mDevice.findObject(UiSelector().text("Cookies and Site Data"))
}

private fun blockCookiesMenuButton() = privacyRow(PrivacySecuritySettingsTestTags.COOKIES, "Block cookies")

private fun blockCookiesDefaultOption() =
    privacyRow(PrivacySecuritySettingsTestTags.COOKIES, "Block cross-site cookies")

private fun sitePermissions() = privacyRow(PrivacySecuritySettingsTestTags.SITE_PERMISSIONS, "Site permissions")

private fun useFingerprintSwitch() =
    privacyRow(PrivacySecuritySettingsTestTags.BIOMETRIC, getStringResource(R.string.preference_security_biometric))

private fun assertUseFingerprintSwitchState(enabled: Boolean = false) =
    assertSwitchState(useFingerprintSwitch(), enabled)

private fun stealthModeSwitch() =
    privacyRow(
        PrivacySecuritySettingsTestTags.SECURE_MODE,
        getStringResource(R.string.preference_privacy_stealth_summary),
    )

private fun assertStealthModeSwitchState(enabled: Boolean = false) = assertSwitchState(stealthModeSwitch(), enabled)

private fun safeBrowsingSwitch() =
    privacyRow(
        PrivacySecuritySettingsTestTags.SAFE_BROWSING,
        getStringResource(R.string.preference_safe_browsing_summary),
    )

private fun assertSafeBrowsingSwitchState(enabled: Boolean = true) = assertSwitchState(safeBrowsingSwitch(), enabled)

private fun httpsOnlyModeSwitch() =
    privacyRow(PrivacySecuritySettingsTestTags.HTTPS_ONLY, getStringResource(R.string.preference_https_only_title))

private fun assertHttpsOnlyModeSwitchState(enabled: Boolean = true) = assertSwitchState(httpsOnlyModeSwitch(), enabled)

private fun sendDailyUsagePingSwitch(): UiObject {
    privacySettingsList().scrollToEnd(MAX_SCROLL_SWIPES)
    return privacyRow(
        PrivacySecuritySettingsTestTags.DAILY_USAGE_PING,
        getStringResource(R.string.preference_daily_usage_ping_description),
    )
}

private fun assertSendDataSwitchState(enabled: Boolean = false) = assertSwitchState(sendDailyUsagePingSwitch(), enabled)

private fun exceptionsList() =
    privacyRow(PrivacySecuritySettingsTestTags.EXCEPTIONS, getStringResource(R.string.preference_exceptions))

private fun blockCookiesPromptHeading(): UiObject {
    mDevice
        .findObject(UiSelector().resourceId(PrivacySecuritySettingsTestTags.COOKIES_DIALOG_OPTIONS))
        .waitForExists(waitingTime)
    return mDevice.findObject(UiSelector().text(getStringResource(R.string.preference_privacy_category_cookies)))
}

/** Finds the cookies dialog option at [index] and checks that it shows [text]. */
private fun cookiesOption(index: Int, text: String) =
    composeRow(PrivacySecuritySettingsTestTags.COOKIES_OPTION_PREFIX + index, text)

private fun blockCookiesYesPleaseOption() =
    cookiesOption(0, getStringResource(R.string.preference_privacy_should_block_cookies_yes_option2))

private fun block3rdPartyCookiesOnlyOption() =
    cookiesOption(1, getStringResource(R.string.preference_privacy_should_block_cookies_third_party_only_option))

private fun block3rdPartyTrackerCookiesOnlyOption() =
    cookiesOption(
        2,
        getStringResource(R.string.preference_privacy_should_block_cookies_third_party_tracker_cookies_option),
    )

private fun blockCrossSiteCookiesOption() =
    cookiesOption(3, getStringResource(R.string.preference_privacy_should_block_cookies_cross_site_option))

private fun noThanksOption() =
    cookiesOption(4, getStringResource(R.string.preference_privacy_should_block_cookies_no_option2))

private fun cancelBlockCookiesPrompt() =
    mDevice.findObject(UiSelector().textContains(getStringResource(R.string.action_cancel)))
