/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.activity

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.hardware.camera2.CameraManager
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.rule.GrantPermissionRule
import kotlinx.coroutines.runBlocking
import mozilla.components.support.ktx.util.PromptAbuserDetector
import org.junit.After
import org.junit.Assume
import org.junit.Before
import org.junit.Ignore
import org.junit.Rule
import org.junit.Test
import org.mozilla.focus.activity.robots.homeScreen
import org.mozilla.focus.activity.robots.searchScreen
import org.mozilla.focus.helpers.FeatureSettingsHelper
import org.mozilla.focus.helpers.FocusTestRule
import org.mozilla.focus.helpers.MainActivityFirstrunTestRule
import org.mozilla.focus.helpers.MockLocationUpdatesRule
import org.mozilla.focus.helpers.TestAssetHelper.genericAsset
import org.mozilla.focus.helpers.TestAssetHelper.getMediaTestAsset
import org.mozilla.focus.helpers.TestHelper.exitToTop
import org.mozilla.focus.helpers.TestHelper.grantAppPermission
import org.mozilla.focus.helpers.TestHelper.mDevice
import org.mozilla.focus.helpers.TestHelper.packageName
import org.mozilla.focus.helpers.TestHelper.waitingTime
import org.mozilla.focus.testAnnotations.SmokeTest

class SitePermissionsTest {
    private val featureSettingsHelper = FeatureSettingsHelper()

    // Test page created and handled by the Mozilla mobile test-eng team
    private val permissionsPage = "https://mozilla-mobile.github.io/testapp/permissions"
    private val permissionsPageHost = "mozilla-mobile.github.io"
    private val cameraManager =
        (InstrumentationRegistry.getInstrumentation().targetContext.getSystemService(Context.CAMERA_SERVICE)
            as CameraManager)

    @get:Rule(order = 0) val focusTestRule: FocusTestRule = FocusTestRule()

    private val webServerRule
        get() = focusTestRule.mockWebServerRule

    @get:Rule val mActivityTestRule = MainActivityFirstrunTestRule(showFirstRun = false)

    @get:Rule
    val grantPermissionRule: GrantPermissionRule = GrantPermissionRule.grant(Manifest.permission.ACCESS_COARSE_LOCATION)

    @get:Rule val mockLocationUpdatesRule = MockLocationUpdatesRule()

    @Before
    fun setUp() {
        featureSettingsHelper.setCfrForTrackingProtectionEnabled(false)
        featureSettingsHelper.setSearchWidgetDialogEnabled(false)
        PromptAbuserDetector.validationsEnabled = false
    }

    @After
    fun tearDown() {
        featureSettingsHelper.resetAllFeatureFlags()
        PromptAbuserDetector.validationsEnabled = true
    }

    @Test
    fun sitePermissionsSettingsItemsTest() {
        homeScreen {}
            .openMainMenu {}
            .openSettings {}
            .openPrivacySettingsMenu {}
            .clickSitePermissionsSettings {
                verifySitePermissionsItems()
            }
    }

    @SmokeTest
    @Test
    fun autoplayPermissionsSettingsItemsTest() {
        homeScreen {}
            .openMainMenu {}
            .openSettings {}
            .openPrivacySettingsMenu {}
            .clickSitePermissionsSettings {
                openAutoPlaySettings()
                verifyAutoplaySection()
            }
    }

    // Tests the default autoplay setting: Block audio only on a video with autoplay attribute and not muted
    @SmokeTest
    @Test
    fun blockAudioAutoplayPermissionTest() {
        val videoPage = webServerRule.server.getMediaTestAsset("videoPage")

        searchScreen {}
            .loadPage(videoPage.url) {
                progressBar.waitUntilGone(waitingTime)
                // an un-muted video won't be able to autoplay with this setting, so we have to press play
                clickPlayButton()
                waitForPlaybackToStart()
            }
    }

    // Tests the default autoplay setting: Block audio only on a video with autoplay and muted attributes
    @SmokeTest
    @Test
    fun blockAudioAutoplayPermissionOnMutedVideoTest() {
        val mutedVideoPage = webServerRule.server.getMediaTestAsset("mutedVideoPage")

        searchScreen {}
            .loadPage(mutedVideoPage.url) {
                // a muted video will autoplay with this setting
                waitForPlaybackToStart()
            }
    }

    // Tests the autoplay setting: Allow audio and video on a video with autoplay attribute and not muted
    @Ignore("Failing, see: https://bugzilla.mozilla.org/show_bug.cgi?id=1830312")
    @SmokeTest
    @Test
    fun allowAudioVideoAutoplayPermissionTest() {
        val videoPage = webServerRule.server.getMediaTestAsset("videoPage")

        homeScreen {}
            .openMainMenu {}
            .openSettings {}
            .openPrivacySettingsMenu {}
            .clickSitePermissionsSettings {
                openAutoPlaySettings()
                selectAllowAudioVideoAutoplay()
                exitToTop()
            }
        searchScreen {}
            .loadPage(videoPage.url) {
                waitForPlaybackToStart()
            }
    }

    // Tests the autoplay setting: Allow audio and video on a video with autoplay and muted attributes
    @SmokeTest
    @Test
    fun allowAudioVideoAutoplayPermissionOnMutedVideoTest() {
        val genericPage = webServerRule.server.genericAsset
        val mutedVideoPage = webServerRule.server.getMediaTestAsset("mutedVideoPage")

        homeScreen {}
            .openMainMenu {}
            .openSettings {}
            .openPrivacySettingsMenu {}
            .clickSitePermissionsSettings {
                openAutoPlaySettings()
                selectAllowAudioVideoAutoplay()
                exitToTop()
            }
        searchScreen {}.loadPage(genericPage.url) {}.clearBrowsingData {}
        searchScreen {}
            .loadPage(mutedVideoPage.url) {
                waitForPlaybackToStart()
            }
    }

    // Tests the autoplay setting: Block audio and video
    @SmokeTest
    @Test
    fun blockAudioVideoAutoplayPermissionTest() {
        val videoPage = webServerRule.server.getMediaTestAsset("videoPage")

        homeScreen {}
            .openMainMenu {}
            .openSettings {}
            .openPrivacySettingsMenu {}
            .clickSitePermissionsSettings {
                openAutoPlaySettings()
                selectBlockAudioVideoAutoplay()
                exitToTop()
            }
        searchScreen {}
            .loadPage(videoPage.url) {
                clickPlayButton()
                waitForPlaybackToStart()
            }
    }

    @SmokeTest
    @Test
    fun cameraPermissionsSettingsItemsTest() {
        homeScreen {}
            .openMainMenu {}
            .openSettings {}
            .openPrivacySettingsMenu {}
            .clickSitePermissionsSettings {
                openCameraPermissionsSettings()
                verifyPermissionsStateSettings()
                verifyAskToAllowChecked()
                verifyBlockedByAndroidState()
            }
    }

    @SmokeTest
    @Test
    fun locationPermissionsSettingsItemsTest() {
        homeScreen {}
            .openMainMenu {}
            .openSettings {}
            .openPrivacySettingsMenu {}
            .clickSitePermissionsSettings {
                openLocationPermissionsSettings()
                verifyPermissionsStateSettings()
                verifyAskToAllowChecked()
                verifyBlockedByAndroidState()
            }
    }

    @Test
    fun testLocationSharingNotAllowed() {
        searchScreen {}
            .loadPage(permissionsPage) {
                clickGetLocationButton()
                verifyLocationPermissionPrompt(permissionsPageHost)
                denySitePermissionRequest()
                verifyPageContent("User denied geolocation prompt")
            }
    }

    @SmokeTest
    @Test
    // UiAutomation.grantRuntimePermission needs API 28; the shell grant works on every API this test runs on.
    @SuppressLint("DiscouragedApi")
    fun testLocationSharingAllowed() {
        runBlocking {
            mDevice.executeShellCommand("pm grant $packageName android.permission.ACCESS_FINE_LOCATION")
            // Set the mock location to a known value
            mockLocationUpdatesRule.setMockLocation()
        }

        searchScreen {}
            .loadPage(permissionsPage) {
                clickGetLocationButton()
                verifyLocationPermissionPrompt(permissionsPageHost)
                allowSitePermissionRequest()
                verifyPageContent("${mockLocationUpdatesRule.latitude}")
                verifyPageContent("${mockLocationUpdatesRule.longitude}")
            }
    }

    @SmokeTest
    @Test
    fun allowCameraPermissionsTest() {
        Assume.assumeTrue(cameraManager.cameraIdList.isNotEmpty())
        searchScreen {}
            .loadPage(permissionsPage) {
                clickGetCameraButton()
                grantAppPermission()
                verifyCameraPermissionPrompt(permissionsPageHost)
                allowSitePermissionRequest()
                verifyPageContent("Camera allowed")
            }
    }

    @SmokeTest
    @Test
    fun denyCameraPermissionsTest() {
        Assume.assumeTrue(cameraManager.cameraIdList.isNotEmpty())
        searchScreen {}
            .loadPage(permissionsPage) {
                clickGetCameraButton()
                grantAppPermission()
                verifyCameraPermissionPrompt(permissionsPageHost)
                denySitePermissionRequest()
                verifyPageContent("Camera not allowed")
            }
    }
}
