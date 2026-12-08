/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.activity.robots

import androidx.core.net.toUri
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.IdlingRegistry
import androidx.test.espresso.IdlingResource
import androidx.test.espresso.ViewInteraction
import androidx.test.espresso.action.ViewActions
import androidx.test.espresso.action.ViewActions.click
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.RootMatchers
import androidx.test.espresso.matcher.ViewMatchers.isDisplayed
import androidx.test.espresso.matcher.ViewMatchers.withContentDescription
import androidx.test.espresso.matcher.ViewMatchers.withId
import androidx.test.espresso.matcher.ViewMatchers.withText
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiObject
import androidx.test.uiautomator.UiObjectNotFoundException
import androidx.test.uiautomator.UiSelector
import androidx.test.uiautomator.Until
import java.time.LocalDate
import mozilla.components.feature.contextmenu.R as contextmenuR
import mozilla.components.feature.findinpage.R as findinpageR
import mozilla.components.ui.tabcounter.R as tabcounterR
import org.hamcrest.Matchers.not
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.mozilla.focus.R
import org.mozilla.focus.helpers.Constants.RETRY_COUNT
import org.mozilla.focus.helpers.TestHelper.getStringResource
import org.mozilla.focus.helpers.TestHelper.mDevice
import org.mozilla.focus.helpers.TestHelper.packageName
import org.mozilla.focus.helpers.TestHelper.pageLoadingTime
import org.mozilla.focus.helpers.TestHelper.progressBar
import org.mozilla.focus.helpers.TestHelper.waitingTime
import org.mozilla.focus.helpers.TestHelper.waitingTimeShort
import org.mozilla.focus.idlingResources.SessionLoadedIdlingResource

class BrowserRobot {

    private lateinit var sessionLoadedIdlingResource: SessionLoadedIdlingResource

    val progressBar = mDevice.findObject(UiSelector().resourceId("$packageName:id/progress"))

    fun verifyBrowserView() =
        assertTrue(mDevice.findObject(UiSelector().resourceId("$packageName:id/engineView")).waitForExists(waitingTime))

    fun verifyPageContent(expectedText: String, alsoClick: Boolean = false) {
        sessionLoadedIdlingResource = SessionLoadedIdlingResource()

        runWithIdleRes(sessionLoadedIdlingResource) {
            for (i in 1..RETRY_COUNT) {
                try {
                    val obj = webPageItemContainingText(expectedText)
                    assertTrue(obj.waitForExists(pageLoadingTime))
                    if (alsoClick) {
                        obj.click()
                    }
                    break
                } catch (e: AssertionError) {
                    if (i == RETRY_COUNT) {
                        throw e
                    } else {
                        refreshPageIfStillLoading(expectedText)
                    }
                }
            }
        }
    }

    fun verifyTrackingProtectionAlert(expectedText: String) {
        // Because of https://bugzilla.mozilla.org/show_bug.cgi?id=1794130,
        // ETP has delays so we need to refresh the page multiple times until ETP starts working.
        for (i in 1..RETRY_COUNT) {
            try {
                assertTrue(webPageItemContainingText(expectedText).waitForExists(pageLoadingTime))
                // close the JavaScript alert
                mDevice.pressBack()
                break
            } catch (e: AssertionError) {
                if (i == RETRY_COUNT) {
                    throw e
                } else {
                    refreshPageIfStillLoading(expectedText)
                }
            }
        }
    }

    fun refreshPageIfStillLoading(pageContent: String) {
        browserScreen {}
            .openMainMenu {
                when (isReloadButtonDisplayed()) {
                    true -> ThreeDotMainMenuRobot.Transition().clickReloadButton {}
                    false -> {
                        ThreeDotMainMenuRobot.Transition().clickStopLoadingButton {
                            if (
                                !mDevice.findObject(UiSelector().textContains(pageContent)).waitForExists(waitingTime)
                            ) {
                                browserScreen {}.openMainMenu {}.clickReloadButton {}
                            }
                        }
                    }
                }
            }
    }

    fun verifyCustomTabUrl(url: String) {
        val uri = url.toUri()
        val expectedText = uri.host ?: url // fallback if host is null

        verifyPageURL(expectedText)
    }

    fun verifyPageURL(expectedText: String) {
        browserURLbar.waitForExists(waitingTime)
        sessionLoadedIdlingResource = SessionLoadedIdlingResource()

        runWithIdleRes(sessionLoadedIdlingResource) {
            assertTrue(mDevice.findObject(UiSelector().textContains(expectedText)).waitForExists(waitingTime))
        }
    }

    fun clickGetLocationButton() = clickPageObject(webPageItemContainingText("Get Location"))

    fun clickGetCameraButton() = clickPageObject(webPageItemContainingText("Open camera"))

    fun verifyCameraPermissionPrompt(host: String) {
        assertTrue(mDevice.findObject(UiSelector().text("Allow $host to use your camera?")).waitForExists(waitingTime))
    }

    fun verifyLocationPermissionPrompt(host: String) {
        assertTrue(
            mDevice.findObject(UiSelector().text("Allow $host to use your location?")).waitForExists(waitingTime)
        )
    }

    fun allowSitePermissionRequest() {
        if (permissionAllowBtn.waitForExists(waitingTime)) {
            permissionAllowBtn.click()
        }
    }

    fun denySitePermissionRequest() {
        if (permissionDenyBtn.waitForExists(waitingTime)) {
            permissionDenyBtn.click()
        }
    }

    fun longPressLink(linkText: String) = longClickPageObject(webPageItemWithText(linkText))

    fun openLinkInNewTab() {
        mDevice.findObject(UiSelector().textContains("Open link in private tab")).waitForExists(waitingTime)
        openLinkInPrivateTab.perform(click())
    }

    fun verifyNumberOfTabsOpened(tabsCount: Int) {
        assertTrue(
            mDevice
                .findObject(UiSelector().description("Private Tabs Open: $tabsCount. Tap to switch tabs."))
                .waitForExists(waitingTime)
        )
    }

    fun verifyTabsCounterNotShown() {
        assertFalse(
            mDevice.findObject(UiSelector().resourceId("$packageName:id/counter_root")).waitForExists(waitingTimeShort)
        )
    }

    fun verifyShareAppsListOpened() = assertTrue(shareAppsList.waitForExists(waitingTime))

    fun clickPlayButton() = clickPageObject(webPageItemWithText("Play"))

    fun clickPauseButton() = clickPageObject(webPageItemWithText("Pause"))

    fun waitForPlaybackToStart() {
        for (i in 1..RETRY_COUNT) {
            try {
                assertTrue(webPageItemWithText("Media file is playing").waitForExists(pageLoadingTime))
                break
            } catch (e: AssertionError) {
                if (i == RETRY_COUNT) {
                    throw e
                } else {
                    // Video failed to start - refresh the page and try again
                    browserScreen {}
                        .openMainMenu {}
                        .clickReloadButton {
                            progressBar.waitUntilGone(waitingTime)
                            clickPlayButton()
                        }
                }
            }
        }

        // dismiss the js alert
        mDevice.findObject(UiSelector().textContains("ok")).click()
    }

    fun verifyPlaybackStopped() {
        assertTrue(webPageItemWithText("Media file is paused").waitForExists(waitingTime))
        // dismiss the js alert
        mDevice.findObject(UiSelector().textContains("ok")).click()
    }

    fun verifySiteTrackingProtectionIconShown() = assertTrue(securityIcon.waitForExists(waitingTime))

    fun verifySiteInfoIndicatorShown() = assertTrue(site_info_indicator.waitForExists(waitingTime))

    fun verifyLinkContextMenu(linkAddress: String) {
        assertTrue(
            mDevice.findObject(UiSelector().resourceId("$packageName:id/parentPanel")).waitForExists(waitingTime)
        )
        onView(withId(contextmenuR.id.titleView)).check(matches(withText(linkAddress)))
        openLinkInPrivateTab.check(matches(isDisplayed()))
        copyLink.check(matches(isDisplayed()))
        shareLink.check(matches(isDisplayed()))
    }

    fun verifyImageContextMenu(hasLink: Boolean, linkAddress: String) {
        assertTrue(
            mDevice.findObject(UiSelector().resourceId("$packageName:id/parentPanel")).waitForExists(waitingTime)
        )
        onView(withId(contextmenuR.id.titleView)).check(matches(withText(linkAddress)))
        if (hasLink) {
            openLinkInPrivateTab.check(matches(isDisplayed()))
            downloadLink.check(matches(isDisplayed()))
        }
        copyLink.check(matches(isDisplayed()))
        shareLink.check(matches(isDisplayed()))
        shareImage.check(matches(isDisplayed()))
        openImageInNewTab.check(matches(isDisplayed()))
        saveImage.check(matches(isDisplayed()))
        copyImageLocation.check(matches(isDisplayed()))
    }

    fun clickContextMenuCopyLink(): ViewInteraction = copyLink.perform(click())

    fun clickShareImage() = shareImage.inRoot(RootMatchers.isDialog()).check(matches(isDisplayed())).perform(click())

    fun clickShareLink(): ViewInteraction = shareLink.perform(click())

    fun clickCopyImageLocation(): ViewInteraction = copyImageLocation.perform(click())

    fun clickLinkMatchingText(expectedText: String) = clickPageObject(webPageItemContainingText(expectedText))

    fun verifyOpenLinksInAppsPrompt(openLinksInAppsEnabled: Boolean) =
        assertOpenLinksInAppsPrompt(openLinksInAppsEnabled)

    fun clickOpenLinksInAppsCancelButton() {
        for (i in 1..RETRY_COUNT) {
            try {
                openLinksInAppsCancelButton.click()
                assertTrue(openLinksInAppsMessage.waitUntilGone(waitingTime))

                break
            } catch (e: AssertionError) {
                if (i == RETRY_COUNT) {
                    throw e
                }
            }
        }
    }

    fun clickOpenLinksInAppsOpenButton() = openLinksInAppsOpenButton.click()

    fun clickDropDownForm() = clickPageObject(webPageItemWithResourceId("dropDown"))

    fun clickCalendarForm() = clickPageObject(webPageItemWithResourceId("calendar"))

    fun selectDate() {
        mDevice
            .findObject(UiSelector().textContains("$currentDay").descriptionContains("$currentMonth $currentDay"))
            .click()
    }

    fun clickButtonWithText(button: String) = mDevice.findObject(UiSelector().textContains(button)).click()

    fun clickSubmitDateButton() = clickPageObject(webPageItemWithResourceId("submitDate"))

    fun verifySelectedDate() {
        mDevice.findObject(UiSelector().textContains("Submit date").resourceId("submitDate")).waitForExists(waitingTime)

        assertTrue(mDevice.findObject(UiSelector().text("Selected date is: $currentDate")).waitForExists(waitingTime))
    }

    fun clickAndWriteTextInInputBox(text: String) {
        clickPageObject(webPageItemWithResourceId("textInput"))
        setPageObjectText(webPageItemWithResourceId("textInput"), text)
    }

    fun longPressTextInputBox() = longClickPageObject(webPageItemWithResourceId("textInput"))

    fun longClickText(expectedText: String) = longClickPageObject(webPageItemContainingText(expectedText))

    fun longClickAndCopyText(expectedText: String) {
        var currentTries = 0
        while (currentTries++ < 3) {
            try {
                longClickPageObject(webPageItemContainingText(expectedText))

                webPageItemContainingText("Copy").waitForExists(waitingTime)
                mDevice.findObject(By.textContains("Copy")).click()

                break
            } catch (e: NullPointerException) {
                browserScreen {}.openMainMenu {}.clickReloadButton {}
            }
        }
    }

    fun verifyCopyOptionDoesNotExist() =
        assertFalse(mDevice.findObject(UiSelector().textContains("Copy")).waitForExists(waitingTime))

    fun clickAndPasteTextInInputBox() {
        var currentTries = 0
        while (currentTries++ < 3) {
            try {
                mDevice.findObject(UiSelector().textContains("Paste")).waitForExists(waitingTime)
                mDevice.findObject(By.textContains("Paste")).click()
                break
            } catch (e: NullPointerException) {
                longPressTextInputBox()
            }
        }
    }

    fun clickSubmitTextInputButton() = clickPageObject(webPageItemWithResourceId("submitInput"))

    fun selectDropDownOption(optionName: String) {
        mDevice.findObject(UiSelector().resourceId("$packageName:id/customPanel")).waitForExists(waitingTime)
        mDevice.findObject(UiSelector().textContains(optionName)).click()
    }

    fun clickSubmitDropDownButton() = clickPageObject(webPageItemWithResourceId("submitOption"))

    fun verifySelectedDropDownOption(optionName: String) {
        mDevice
            .findObject(UiSelector().textContains("Submit drop down option").resourceId("submitOption"))
            .waitForExists(waitingTime)

        assertTrue(mDevice.findObject(UiSelector().text("Selected option is: $optionName")).waitForExists(waitingTime))
    }

    fun enterFindInPageQuery(expectedText: String) {
        mDevice.wait(Until.findObject(By.res("$packageName:id/find_in_page_query_text")), waitingTime)
        findInPageQuery.perform(ViewActions.clearText())
        mDevice.wait(Until.gone(By.res("$packageName:id/find_in_page_result_text")), waitingTime)
        findInPageQuery.perform(ViewActions.typeText(expectedText))
        mDevice.wait(Until.findObject(By.res("$packageName:id/find_in_page_result_text")), waitingTime)
    }

    fun verifyFindInPageResult(ratioCounter: String) =
        assertTrue(mDevice.findObject(UiSelector().textContains(ratioCounter)).waitForExists(waitingTime))

    fun clickFindInPageNextButton() = findInPageNextButton.click()

    fun clickFindInPagePrevButton() = findInPagePrevButton.click()

    fun closeFindInPage() {
        findInPageCloseButton.perform(click())
        findInPageQuery.check(matches(not(isDisplayed())))
    }

    fun verifyCookiesEnabled(areCookiesEnabled: String) {
        for (i in 1..RETRY_COUNT) {
            try {
                assertTrue(
                    mDevice
                        .findObject(
                            UiSelector()
                                .resourceId("cookie_message")
                                .childSelector(UiSelector().textContains(areCookiesEnabled))
                        )
                        .waitForExists(waitingTime)
                )
                break
            } catch (e: AssertionError) {
                if (i == RETRY_COUNT) {
                    throw e
                } else {
                    refreshPageIfStillLoading(areCookiesEnabled)
                }
            }
        }
    }

    fun clickSetCookiesButton() = clickPageObject(webPageItemWithResourceId("setCookies"))

    fun clickPageObject(webPageItem: UiObject) {
        for (i in 1..RETRY_COUNT) {
            try {
                webPageItem.also {
                    it.waitForExists(waitingTime)
                    it.click()
                }

                break
            } catch (e: UiObjectNotFoundException) {
                if (i == RETRY_COUNT) {
                    throw e
                } else {
                    browserScreen {}
                        .openMainMenu {}
                        .clickReloadButton {
                            progressBar.waitUntilGone(waitingTime)
                        }
                }
            }
        }
    }

    fun longClickPageObject(webPageItem: UiObject) {
        for (i in 1..RETRY_COUNT) {
            try {
                webPageItem.also {
                    it.waitForExists(waitingTime)
                    it.longClick()
                }

                break
            } catch (e: UiObjectNotFoundException) {
                if (i == RETRY_COUNT) {
                    throw e
                } else {
                    browserScreen {}
                        .openMainMenu {}
                        .clickReloadButton {
                            progressBar.waitUntilGone(waitingTime)
                        }
                }
            }
        }
    }

    private fun setPageObjectText(webPageItem: UiObject, text: String) {
        for (i in 1..RETRY_COUNT) {
            try {
                webPageItem.also {
                    it.waitForExists(waitingTime)
                    it.setText(text)
                }

                break
            } catch (e: UiObjectNotFoundException) {
                if (i == RETRY_COUNT) {
                    throw e
                } else {
                    browserScreen {}
                        .openMainMenu {}
                        .clickReloadButton {
                            progressBar.waitUntilGone(waitingTime)
                        }
                }
            }
        }
    }

    class Transition {
        fun openSearchBar(interact: SearchRobot.() -> Unit): SearchRobot.Transition {
            browserURLbar.waitForExists(waitingTime)
            browserURLbar.click()

            SearchRobot().interact()
            return SearchRobot.Transition()
        }

        fun clearBrowsingData(interact: HomeScreenRobot.() -> Unit): HomeScreenRobot.Transition {
            eraseBrowsingButton.check(matches(isDisplayed())).perform(click())

            HomeScreenRobot().interact()
            return HomeScreenRobot.Transition()
        }

        fun openMainMenu(interact: ThreeDotMainMenuRobot.() -> Unit): ThreeDotMainMenuRobot.Transition {
            browserURLbar.waitForExists(waitingTime)
            assertTrue(mainMenu.waitForExists(waitingTime))
            mainMenu.click()
            mDevice.waitForIdle()

            ThreeDotMainMenuRobot().interact()
            return ThreeDotMainMenuRobot.Transition()
        }

        fun openSiteSettingsMenu(interact: HomeScreenRobot.() -> Unit): HomeScreenRobot.Transition {
            securityIcon.click()

            HomeScreenRobot().interact()
            return HomeScreenRobot.Transition()
        }

        fun openSiteSecurityInfoSheet(
            interact: SiteSecurityInfoSheetRobot.() -> Unit
        ): SiteSecurityInfoSheetRobot.Transition {
            if (securityIcon.exists()) {
                securityIcon.click()
            } else {
                site_info_indicator.click()
            }

            SiteSecurityInfoSheetRobot().interact()
            return SiteSecurityInfoSheetRobot.Transition()
        }

        fun openTabsTray(interact: TabsTrayRobot.() -> Unit): TabsTrayRobot.Transition {
            tabsCounter.perform(click())

            TabsTrayRobot().interact()
            return TabsTrayRobot.Transition()
        }

        fun goToPreviousPage(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
            mDevice.pressBack()
            progressBar.waitUntilGone(waitingTime)

            BrowserRobot().interact()
            return BrowserRobot.Transition()
        }

        fun clickSaveImage(interact: DownloadRobot.() -> Unit): DownloadRobot.Transition {
            saveImage.inRoot(RootMatchers.isDialog()).check(matches(isDisplayed())).perform(click())

            DownloadRobot().interact()
            return DownloadRobot.Transition()
        }
    }
}

fun browserScreen(interact: BrowserRobot.() -> Unit): BrowserRobot.Transition {
    BrowserRobot().interact()
    return BrowserRobot.Transition()
}

inline fun runWithIdleRes(ir: IdlingResource?, pendingCheck: () -> Unit) {
    try {
        IdlingRegistry.getInstance().register(ir)
        pendingCheck()
    } finally {
        IdlingRegistry.getInstance().unregister(ir)
    }
}

private fun assertOpenLinksInAppsPrompt(openLinksInAppsEnabled: Boolean) {
    if (openLinksInAppsEnabled) {
        mDevice.findObject(UiSelector().resourceId("$packageName:id/parentPanel")).waitForExists(waitingTime)
        assertTrue(openLinksInAppsMessage.waitForExists(waitingTimeShort))
        assertTrue(openLinksInAppsCancelButton.waitForExists(waitingTimeShort))
        assertTrue(openLinksInAppsOpenButton.waitForExists(waitingTimeShort))
    } else {
        assertFalse(
            mDevice.findObject(UiSelector().resourceId("$packageName:id/parentPanel")).waitForExists(waitingTimeShort)
        )
    }
}

private val browserURLbar =
    mDevice.findObject(UiSelector().resourceId("$packageName:id/mozac_browser_toolbar_url_view"))

private val eraseBrowsingButton = onView(withContentDescription("Erase browsing history"))

private val tabsCounter = onView(withId(tabcounterR.id.counter_root))

private val mainMenu
    get() = mDevice.findObject(UiSelector().description(getStringResource(R.string.content_description_menu)))

private val shareAppsList = mDevice.findObject(UiSelector().resourceId("android:id/resolver_list"))

private val securityIcon =
    mDevice.findObject(UiSelector().resourceId("$packageName:id/mozac_browser_toolbar_tracking_protection_indicator"))

private val site_info_indicator =
    mDevice.findObject(UiSelector().resourceId("$packageName:id/mozac_browser_toolbar_site_info_indicator"))

// Link long-tap context menu items
private val openLinkInPrivateTab = onView(withText("Open link in private tab"))

private val copyLink = onView(withText("Copy link"))

private val shareLink = onView(withText("Share link"))

// Image long-tap context menu items
private val openImageInNewTab = onView(withText("Open image in new tab"))

private val downloadLink = onView(withText("Download link"))

private val saveImage = onView(withText("Save image"))

private val copyImageLocation = onView(withText("Copy image location"))

private val shareImage = onView(withText("Share image"))

// Find in page toolbar
private val findInPageQuery = onView(withId(findinpageR.id.find_in_page_query_text))

private val findInPageNextButton = mDevice.findObject(UiSelector().resourceId("$packageName:id/find_in_page_next_btn"))

private val findInPagePrevButton = mDevice.findObject(UiSelector().resourceId("$packageName:id/find_in_page_prev_btn"))

private val findInPageCloseButton = onView(withId(findinpageR.id.find_in_page_close_btn))

private val openLinksInAppsMessage = mDevice.findObject(UiSelector().resourceId("$packageName:id/alertTitle"))

private val openLinksInAppsCancelButton = mDevice.findObject(UiSelector().textContains("CANCEL"))

private val openLinksInAppsOpenButton =
    mDevice.findObject(
        UiSelector().index(1).textContains("OPEN").className("android.widget.Button").packageName(packageName)
    )

private val currentDate = LocalDate.now()
private val currentDay = currentDate.dayOfMonth
private val currentMonth = currentDate.month

private val permissionAllowBtn = mDevice.findObject(UiSelector().resourceId("$packageName:id/allow_button"))

private val permissionDenyBtn = mDevice.findObject(UiSelector().resourceId("$packageName:id/deny_button"))

private fun webPageItemContainingText(itemText: String) = mDevice.findObject(UiSelector().textContains(itemText))

private fun webPageItemWithText(itemText: String) = mDevice.findObject(UiSelector().text(itemText))

private fun webPageItemWithResourceId(resourceId: String) = mDevice.findObject(UiSelector().resourceId(resourceId))
