/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.settings.privacy.PrivacySecuritySettingsTestTags as Tags
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class PrivacySecuritySettingsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private var toolTipDismissClicks = 0
    private val settingChanges = mutableListOf<Pair<PrivacySecuritySetting, Boolean>>()
    private val learnMoreClicks = mutableListOf<PrivacySecuritySetting>()
    private val cookieOptionSelections = mutableListOf<Int>()
    private var sitePermissionsClicks = 0
    private var exceptionsClicks = 0

    private val allOn =
        PrivacySecuritySettingsUiState(
            showToolTip = true,
            blockAdTrackers = true,
            blockAnalyticTrackers = true,
            blockSocialTrackers = true,
            blockOtherTrackers = true,
            blockWebFonts = true,
            blockJavaScript = true,
            cookieOptionIndex = 3,
            exceptionsEnabled = true,
            biometricEnabled = true,
            useBiometrics = true,
            secureModeEnabled = true,
            secureMode = true,
            safeBrowsing = true,
            httpsOnly = true,
            dailyUsagePing = true,
        )

    private val allOff =
        allOn.copy(
            showToolTip = false,
            blockAdTrackers = false,
            blockAnalyticTrackers = false,
            blockSocialTrackers = false,
            blockOtherTrackers = false,
            blockWebFonts = false,
            blockJavaScript = false,
            cookieOptionIndex = 0,
            useBiometrics = false,
            secureMode = false,
            safeBrowsing = false,
            httpsOnly = false,
            dailyUsagePing = false,
        )

    private val switchTags =
        mapOf(
            Tags.BLOCK_ADS to PrivacySecuritySetting.BLOCK_ADS,
            Tags.BLOCK_ANALYTICS to PrivacySecuritySetting.BLOCK_ANALYTICS,
            Tags.BLOCK_SOCIAL to PrivacySecuritySetting.BLOCK_SOCIAL,
            Tags.BLOCK_OTHER to PrivacySecuritySetting.BLOCK_OTHER,
            Tags.BLOCK_WEB_FONTS to PrivacySecuritySetting.BLOCK_WEB_FONTS,
            Tags.BLOCK_JAVASCRIPT to PrivacySecuritySetting.BLOCK_JAVASCRIPT,
            Tags.BIOMETRIC to PrivacySecuritySetting.BIOMETRIC,
            Tags.SECURE_MODE to PrivacySecuritySetting.SECURE_MODE,
            Tags.SAFE_BROWSING to PrivacySecuritySetting.SAFE_BROWSING,
            Tags.HTTPS_ONLY to PrivacySecuritySetting.HTTPS_ONLY,
            Tags.DAILY_USAGE_PING to PrivacySecuritySetting.DAILY_USAGE_PING,
        )

    private val cookieEntries: Array<String>
        get() = testContext.resources.getStringArray(R.array.cookies_options_entries)

    private fun setContent(state: PrivacySecuritySettingsUiState) {
        composeTestRule.setContent {
            FocusTheme {
                PrivacySecuritySettingsScreen(
                    state = state,
                    onToolTipDismiss = { toolTipDismissClicks++ },
                    onSettingChange = { setting, value -> settingChanges.add(setting to value) },
                    onLearnMoreClick = { learnMoreClicks.add(it) },
                    onCookieOptionSelected = { cookieOptionSelections.add(it) },
                    onSitePermissionsClick = { sitePermissionsClicks++ },
                    onExceptionsClick = { exceptionsClicks++ },
                )
            }
        }
    }

    private fun scrollTo(tag: String) = composeTestRule.onNodeWithTag(tag).performScrollTo()

    @Test
    fun `WHEN the screen is shown THEN all section headers, titles and summaries are displayed`() {
        setContent(allOn)

        val appName = testContext.getString(R.string.app_name)
        listOf(
                testContext.getString(R.string.preference_category_tracking_protection3),
                testContext.getString(R.string.preference_privacy_block_ads),
                testContext.getString(R.string.preference_privacy_block_ads_summary),
                testContext.getString(R.string.preference_privacy_block_analytics),
                testContext.getString(R.string.preference_privacy_block_analytics_summary),
                testContext.getString(R.string.preference_privacy_block_social),
                testContext.getString(R.string.preference_privacy_block_social_summary),
                testContext.getString(R.string.preference_privacy_block_content),
                testContext.getString(R.string.preference_privacy_block_content_summary2),
                testContext.getString(R.string.preference_category_web_content),
                testContext.getString(R.string.preference_performance_block_webfonts),
                testContext.getString(R.string.preference_performance_block_webfonts_summary),
                testContext.getString(R.string.preference_performance_block_javascript),
                testContext.getString(R.string.preference_performance_block_javascript_summary),
                testContext.getString(R.string.preference_category_cookies),
                testContext.getString(R.string.preference_privacy_category_cookies),
                testContext.getString(R.string.preference_site_permissions),
                testContext.getString(R.string.preference_exceptions),
                testContext.getString(R.string.preference_category_switching_apps),
                testContext.getString(R.string.preference_security_biometric),
                testContext.getString(R.string.preference_security_biometric_summary2, appName),
                testContext.getString(R.string.preference_privacy_secure_mode),
                testContext.getString(R.string.preference_privacy_stealth_summary),
                testContext.getString(R.string.preference_category_security),
                testContext.getString(R.string.preference_safe_browsing_title),
                testContext.getString(R.string.preference_safe_browsing_summary),
                testContext.getString(R.string.preference_https_only_title),
                testContext.getString(R.string.preference_https_only_summary3),
                testContext.getString(R.string.preference_category_data_choices),
                testContext.getString(R.string.preference_daily_usage_ping_title),
                testContext.getString(R.string.preference_daily_usage_ping_description),
            )
            .forEach { composeTestRule.onNodeWithText(it).performScrollTo().assertIsDisplayed() }
    }

    @Test
    fun `GIVEN the tooltip is enabled THEN it is shown`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(Tags.TOOL_TIP).assertIsDisplayed()
        composeTestRule.onNodeWithText(testContext.getString(R.string.tool_tip_title)).assertIsDisplayed()
    }

    @Test
    fun `GIVEN the tooltip is disabled THEN it is not shown`() {
        setContent(allOff)

        composeTestRule.onNodeWithTag(Tags.TOOL_TIP).assertDoesNotExist()
    }

    @Test
    fun `WHEN the tooltip close button is clicked THEN its callback is invoked`() {
        setContent(allOn)

        composeTestRule
            .onNodeWithContentDescription(testContext.getString(R.string.tool_tip_dismiss_button_content_description))
            .performClick()

        assertEquals(1, toolTipDismissClicks)
    }

    @Test
    fun `GIVEN all settings are on THEN every switch is on`() {
        setContent(allOn)

        switchTags.keys.forEach { scrollTo(it).assertIsOn() }
    }

    @Test
    fun `GIVEN all settings are off THEN every switch is off`() {
        setContent(allOff)

        switchTags.keys.forEach { scrollTo(it).assertIsOff() }
    }

    @Test
    fun `WHEN every switch that is on is clicked THEN each callback is invoked with false`() {
        setContent(allOn)

        switchTags.keys.forEach { scrollTo(it).performClick() }

        assertEquals(switchTags.values.map { it to false }, settingChanges)
    }

    @Test
    fun `WHEN every switch that is off is clicked THEN each callback is invoked with true`() {
        setContent(allOff)

        switchTags.keys.forEach { scrollTo(it).performClick() }

        assertEquals(switchTags.values.map { it to true }, settingChanges)
    }

    @Test
    fun `GIVEN the biometric and stealth rows are disabled WHEN they are clicked THEN no callback is invoked`() {
        setContent(allOn.copy(biometricEnabled = false, secureModeEnabled = false))

        scrollTo(Tags.BIOMETRIC).assertIsNotEnabled().performClick()
        scrollTo(Tags.SECURE_MODE).assertIsNotEnabled().assertIsOn().performClick()

        assertEquals(emptyList<Pair<PrivacySecuritySetting, Boolean>>(), settingChanges)
    }

    @Test
    fun `WHEN the learn more links are clicked THEN their callbacks are invoked and no switch is toggled`() {
        setContent(allOn)

        scrollTo(Tags.SAFE_BROWSING_LEARN_MORE).performClick()
        scrollTo(Tags.HTTPS_ONLY_LEARN_MORE).performClick()
        scrollTo(Tags.DAILY_USAGE_PING_LEARN_MORE).performClick()

        assertEquals(
            listOf(
                PrivacySecuritySetting.SAFE_BROWSING,
                PrivacySecuritySetting.HTTPS_ONLY,
                PrivacySecuritySetting.DAILY_USAGE_PING,
            ),
            learnMoreClicks,
        )
        assertEquals(emptyList<Pair<PrivacySecuritySetting, Boolean>>(), settingChanges)
    }

    @Test
    fun `GIVEN the exceptions row is disabled WHEN it is clicked THEN its callback is not invoked`() {
        setContent(allOn.copy(exceptionsEnabled = false))

        scrollTo(Tags.EXCEPTIONS).assertIsNotEnabled().performClick()

        assertEquals(0, exceptionsClicks)
    }

    @Test
    fun `GIVEN the exceptions row is enabled WHEN it is clicked THEN its callback is invoked`() {
        setContent(allOn)

        scrollTo(Tags.EXCEPTIONS).assertIsEnabled().assertHasClickAction().performClick()

        assertEquals(1, exceptionsClicks)
        assertEquals(0, sitePermissionsClicks)
    }

    @Test
    fun `WHEN the site permissions row is clicked THEN its callback is invoked`() {
        setContent(allOn)

        scrollTo(Tags.SITE_PERMISSIONS).assertHasClickAction().performClick()

        assertEquals(1, sitePermissionsClicks)
        assertEquals(0, exceptionsClicks)
    }

    @Test
    fun `GIVEN a cookie option index THEN the cookies row shows that option as summary`() {
        setContent(allOn)

        scrollTo(Tags.COOKIES)
            .assertTextEquals(testContext.getString(R.string.preference_privacy_category_cookies), cookieEntries[3])
    }

    @Test
    fun `WHEN the cookies row is clicked THEN a dialog with all options and the current one selected is shown`() {
        setContent(allOn)

        scrollTo(Tags.COOKIES).performClick()

        composeTestRule.onNodeWithTag(Tags.COOKIES_DIALOG_OPTIONS).assertIsDisplayed()
        cookieEntries.forEachIndexed { index, entry ->
            val option = composeTestRule.onNodeWithTag(Tags.COOKIES_OPTION_PREFIX + index)
            option.assertTextEquals(entry)
            if (index == 3) option.assertIsSelected() else option.assertIsNotSelected()
        }
        assertEquals(5, cookieEntries.size)
    }

    @Test
    fun `WHEN a cookie option is selected THEN its callback is invoked and the dialog is closed`() {
        setContent(allOn)

        scrollTo(Tags.COOKIES).performClick()
        composeTestRule.onNodeWithTag(Tags.COOKIES_OPTION_PREFIX + 0).performClick()

        assertEquals(listOf(0), cookieOptionSelections)
        composeTestRule.onNodeWithTag(Tags.COOKIES_DIALOG_OPTIONS).assertDoesNotExist()
    }

    @Test
    fun `WHEN the cookies dialog is cancelled THEN it is closed without a selection`() {
        setContent(allOn)

        scrollTo(Tags.COOKIES).performClick()
        composeTestRule.onNodeWithText(testContext.getString(R.string.action_cancel)).performClick()

        assertEquals(emptyList<Int>(), cookieOptionSelections)
        composeTestRule.onNodeWithTag(Tags.COOKIES_DIALOG_OPTIONS).assertDoesNotExist()
    }
}
