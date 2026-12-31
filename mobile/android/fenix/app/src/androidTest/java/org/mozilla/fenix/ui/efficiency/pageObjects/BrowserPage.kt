/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.pageObjects

import android.annotation.SuppressLint
import android.os.SystemClock
import android.util.Log
import android.view.WindowManager
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ComposeTimeoutException
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performTouchInput
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Until
import java.util.concurrent.CountDownLatch
import kotlin.test.assertNotNull
import mozilla.components.browser.state.selector.selectedTab
import mozilla.components.compose.browser.toolbar.concept.BrowserToolbarTestTags.ADDRESSBAR_URL
import mozilla.components.compose.browser.toolbar.concept.BrowserToolbarTestTags.ADDRESSBAR_URL_BOX
import mozilla.components.concept.engine.EngineSession
import mozilla.components.concept.engine.mediasession.MediaSession
import mozilla.components.feature.contextmenu.R as contextMenuR
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.mozilla.fenix.Config
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.helpers.AppAndSystemHelper.isExternalAppBrowserActivityInCurrentTask
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.helpers.HomeActivityIntentTestRule
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTime
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTimeLong
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTimeShort
import org.mozilla.fenix.helpers.TestHelper.appContext
import org.mozilla.fenix.helpers.TestHelper.mDevice
import org.mozilla.fenix.helpers.TestHelper.packageName
import org.mozilla.fenix.helpers.ext.waitNotNull
import org.mozilla.fenix.ui.efficiency.core.WaitPolicy
import org.mozilla.fenix.ui.efficiency.core.driveUntil
import org.mozilla.fenix.ui.efficiency.core.waitFor
import org.mozilla.fenix.ui.efficiency.data.AddressDetails
import org.mozilla.fenix.ui.efficiency.helpers.BasePage
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.helpers.SwipeDirection
import org.mozilla.fenix.ui.efficiency.navigation.NavigationGraph
import org.mozilla.fenix.ui.efficiency.navigation.NavigationOptions
import org.mozilla.fenix.ui.efficiency.navigation.NavigationStep
import org.mozilla.fenix.ui.efficiency.selectors.BrowserPageSelectors
import org.mozilla.fenix.ui.efficiency.selectors.DownloadsSelectors
import org.mozilla.fenix.ui.efficiency.selectors.MainMenuSelectors
import org.mozilla.fenix.ui.efficiency.selectors.SearchBarSelectors
import org.mozilla.fenix.ui.efficiency.selectors.ToolbarSelectors

class BrowserPage(composeRule: AndroidComposeTestRule<HomeActivityIntentTestRule, *>) : BasePage(composeRule) {
    override val pageName = "BrowserPage"

    internal override fun registerNavigation(builder: NavigationGraph.Builder) {
        builder.register(
            from = "HomePage",
            to = pageName,
            steps =
                listOf(
                    NavigationStep.Click(ToolbarSelectors.TOOLBAR_URL_BOX),
                    NavigationStep.EnterText(SearchBarSelectors.TOOLBAR_IN_EDIT_MODE),
                    NavigationStep.PressEnter(SearchBarSelectors.TOOLBAR_IN_EDIT_MODE),
                ),
        )

        // Use UIAutomator selector to avoid Compose sync hanging when GeckoView is active.
        builder.register(
            from = pageName,
            to = pageName,
            steps =
                listOf(
                    NavigationStep.Click(ToolbarSelectors.TOOLBAR_URL_BOX_UIAUTOMATOR2),
                    NavigationStep.EnterText(SearchBarSelectors.TOOLBAR_IN_EDIT_MODE),
                    NavigationStep.PressEnter(SearchBarSelectors.TOOLBAR_IN_EDIT_MODE),
                ),
        )

        builder.register(
            from = "SearchBarComponent",
            to = pageName,
            steps =
                listOf(
                    NavigationStep.EnterText(SearchBarSelectors.TOOLBAR_IN_EDIT_MODE),
                    NavigationStep.PressEnter(SearchBarSelectors.TOOLBAR_IN_EDIT_MODE),
                ),
        )

        // Opening a new tab lands on the homepage with the search bar in edit mode (keyboard up). A single blind
        // PressBack races that transition: fired before edit mode is up it reaches the activity's back handler and
        // finishes HomeActivity (exits the app), after which the HomePage readiness check can never resolve and times
        // out with "No compose hierarchies found". Wait for edit mode to actually appear, then press back only while
        // the edit-mode box is present and stop the instant it is gone — without the wait, PressBackUntilGone probes
        // before the transition settles, sees edit mode absent, presses zero times and reaches Home with edit mode
        // about to pop up. Mirrors legacy BrowserRobot.goToHomescreen, which waited for the homepage before pressing
        // back. Use UIAutomator selector to avoid Compose sync hanging when GeckoView is active.
        builder.register(
            from = pageName,
            to = "HomePage",
            steps =
                listOf(
                    NavigationStep.Click(ToolbarSelectors.NEW_TAB_BUTTON),
                    NavigationStep.WaitUntilPresent(SearchBarSelectors.TOOLBAR_IN_EDIT_MODE),
                    NavigationStep.PressBackUntilGone(SearchBarSelectors.TOOLBAR_IN_EDIT_MODE),
                ),
        )

        builder.register(
            from = pageName,
            to = "AddToHomeScreenComponent",
            steps =
                listOf(
                    NavigationStep.Click(BrowserPageSelectors.MAIN_MENU_BUTTON),
                    NavigationStep.Click(MainMenuSelectors.MORE_BUTTON),
                    NavigationStep.Click(MainMenuSelectors.ADD_TO_HOMESCREEN_BUTTON),
                ),
        )
    }

    override fun navigateToPage(
        url: String,
        forceNavigation: Boolean,
        navigationOptions: NavigationOptions,
    ): BrowserPage {
        super.navigateToPage(
            url = url.ifBlank { "example.com" },
            forceNavigation = forceNavigation,
            navigationOptions = navigationOptions,
        )
        return this
    }

    override val selectorCatalog = BrowserPageSelectors

    /**
     * Taps the Play control on a web media page (video or audio). The tap is confirmed by [verifyMediaPlaybackState],
     * not by the click call itself -- see [BrowserPageSelectors.MEDIA_PLAY_BUTTON] for why this is an exact-text,
     * fire-and-forget click.
     */
    fun clickMediaPlayButton(): BrowserPage {
        mozClick(BrowserPageSelectors.MEDIA_PLAY_BUTTON)
        return this
    }

    /**
     * Polls the selected tab's media-session playback state until it reaches [expectedState] or the wait budget runs
     * out. Reads the browser store directly rather than the UI, mirroring the legacy BrowserRobot.assertPlaybackState.
     */
    fun verifyMediaPlaybackState(expectedState: MediaSession.PlaybackState): BrowserPage {
        val store = appContext.components.core.store
        val startMillis = SystemClock.uptimeMillis()
        while (SystemClock.uptimeMillis() - startMillis <= waitingTime) {
            if (store.state.selectedTab?.mediaSessionState?.playbackState == expectedState) {
                return this
            }
        }
        fail("Playback did not move to state: $expectedState")
        return this
    }

    fun verifyPageContent(text: String): BrowserPage {
        mDevice.waitNotNull(
            Until.findObject(By.res("$packageName:id/engineView")),
            waitingTime,
        )
        assertTrue(mDevice.wait(Until.findObject(By.textContains(text)), waitingTimeLong) != null)
        return this
    }

    /**
     * Verify [text] is rendered inside the web content (under the engineView), not device-wide like [verifyPageContent]
     * — the URL bar and the HTTPS-Only interstitial both show the hostname, so only a scoped match proves the page body
     * loaded.
     */
    fun verifyWebContent(text: String): BrowserPage {
        val engineView = mDevice.wait(Until.findObject(By.res("$packageName:id/engineView")), waitingTime)
        assertNotNull(engineView, "engineView not found")
        assertNotNull(
            engineView.wait(Until.findObject(By.textContains(text)), waitingTimeLong),
            "Web content did not render text containing '$text'",
        )
        return this
    }

    /**
     * Verify page content that the page only produces after some asynchronous work has settled, reloading between
     * attempts. Needed for the tracking-protection test page, whose "<category> blocked" report is written once
     * trackers have been processed — a plain [verifyPageContent] can run before that lands and no amount of waiting on
     * the current document will make it appear.
     *
     * Mirrors the legacy BrowserRobot.verifyTrackingProtectionWebContent, which retried each assertion with a page
     * refresh for the same reason.
     */
    fun verifyPageContentWithReload(url: String, text: String, attempts: Int = 3): BrowserPage {
        for (attempt in 1..attempts) {
            try {
                return verifyPageContent(text)
            } catch (e: AssertionError) {
                if (attempt == attempts) throw e
                Log.i("BrowserPage", "verifyPageContentWithReload: '$text' absent on attempt $attempt, reloading")
                navigateToPage(url, forceNavigation = true)
            }
        }
        return this
    }

    fun verifyTranslationSheetIsDisplayed(isDisplayed: Boolean = true): BrowserPage {
        // The "translate from/to" dropdowns render a beat after the sheet frame, title and
        // buttons because they depend on the async page-settings fetch. mozVerifyElementsByGroup
        // is a single-shot check, so firing it the instant the sheet animates in can miss the
        // dropdowns and fail spuriously. Gate on the last-rendered dropdown before the group check.
        if (isDisplayed) {
            mozVerify(BrowserPageSelectors.TRANSLATION_SHEET_TRANSLATE_TO, timeout = waitingTimeLong)
            mozVerifyElementsByGroup(BrowserPageSelectors.Group.NOT_TRANSLATED_PAGE_TRANSLATION_SHEET)
        } else {
            mozWaitUntilAbsent(BrowserPageSelectors.TRANSLATION_SHEET_TRANSLATE_TO, timeout = waitingTimeLong)
            mozVerifyElementsByGroupAbsent(BrowserPageSelectors.Group.NOT_TRANSLATED_PAGE_TRANSLATION_SHEET)
        }
        return this
    }

    // Reload-based recovery for the page-load auto-prompt path, where reloading the page re-triggers
    // the sheet. The menu-opened path (isPageLoadTranslationsPromptEnabled = false) must NOT use this:
    // a reload there dismisses the sheet with no way to bring it back -- call
    // verifyTranslationSheetIsDisplayed() directly instead.
    fun verifyTranslationSheetWithReload(url: String, attempts: Int = 3): BrowserPage {
        for (attempt in 1..attempts) {
            try {
                return verifyTranslationSheetIsDisplayed()
            } catch (e: AssertionError) {
                if (attempt == attempts) throw e
                Log.i(
                    "BrowserPage",
                    "verifyTranslationSheetWithReload: translation sheet absent on attempt $attempt, reloading",
                )
                navigateToPage(url, forceNavigation = true)
            }
        }
        return this
    }

    fun translatePageFromSheet(attempts: Int = 3): BrowserPage {
        mozClick(BrowserPageSelectors.TRANSLATION_SHEET_TRANSLATE_BUTTON)
        // A first-time translation downloads a language model (tens of MB) before it can finish
        // and dismiss the sheet, so on a slow or briefly-dropped network a single wait window
        // isn't enough. Retry the wait -- the download keeps progressing in the background -- rather
        // than failing the first time it overruns. This mirrors the legacy TranslationsRobot's
        // RETRY_COUNT x waitingTimeLong budget.
        for (attempt in 1..attempts) {
            try {
                mozWaitUntilAbsent(BrowserPageSelectors.TRANSLATION_SHEET_TRANSLATE_BUTTON, timeout = waitingTimeLong)
                return this
            } catch (e: AssertionError) {
                if (attempt == attempts) throw e
                Log.i("BrowserPage", "translatePageFromSheet: sheet still up after attempt $attempt, waiting again")
            }
        }
        return this
    }

    fun verifyHttpsOnlyErrorPage(): BrowserPage {
        return verifyPageContent("Secure site not available")
            .verifyPageContent("Most likely, the website simply does not support HTTPS.")
            .verifyPageContent("HTTPS-Only mode will be turned off temporarily")
            .verifyPageContent(HTTPS_ERROR_GO_BACK)
    }

    fun goBackFromHttpsError(): BrowserPage {
        return clickPageContent(HTTPS_ERROR_GO_BACK).clickPageContentIfPresent(HTTPS_ERROR_GO_BACK)
    }

    // --- Error pages ---

    /**
     * Assert the "Address Not Found" error page: its title (not part of
     * [BrowserPageSelectors.Group.ARCHIVE_ERROR_PAGE]) plus the archive-eligible error-page controls — "Try Again",
     * "Check Archived Version" and its description.
     */
    fun verifyAddressNotFoundErrorPage(): BrowserPage {
        mozVerify(BrowserPageSelectors.ADDRESS_NOT_FOUND_ERROR_TITLE)
        mozVerifyElementsByGroup(BrowserPageSelectors.Group.ARCHIVE_ERROR_PAGE)
        return this
    }

    /**
     * Tap "Try Again" and prove it actually reloads the page, rather than just re-checking an error page that looks
     * identical before and after a reload (which would stay green even if the handler stopped reloading). A loading
     * observer is registered on the selected tab before the first tap, and a new load start *followed by* a stop is
     * required: the original error page is already idle, so a bare "loading == false" would match without any reload
     * having happened.
     *
     * The tap is re-issued until a load actually begins: a UiObject2 gesture can land on the error page before Gecko
     * has wired up the button's click handler, in which case the tap is a silent no-op and no reload ever starts.
     * Waiting longer on the same idle page never recovers it (the button looks identical before and after), so each
     * poll that has not yet seen a load start taps again; once one has started, it just waits for the stop.
     */
    fun retryFailedPageAndWaitForReload(): BrowserPage {
        val session =
            checkNotNull(appContext.components.core.store.state.selectedTab?.engineState?.engineSession) {
                "Expected an active tab for Try Again"
            }
        val reloaded = CountDownLatch(1)
        val observer =
            object : EngineSession.Observer {
                @Volatile var started = false

                override fun onLoadingStateChange(loading: Boolean) {
                    if (loading) {
                        started = true
                    } else if (started) {
                        reloaded.countDown()
                    }
                }
            }

        session.register(observer)
        try {
            val outcome =
                waitFor(
                    policy = WaitPolicy.Poll(waitingTimeLong, TRY_AGAIN_TAP_INTERVAL, backoff = false),
                    probe = {
                        if (!observer.started) mozClick(BrowserPageSelectors.ERROR_TRY_AGAIN_BUTTON_FOR_CLICK)
                        reloaded.count == 0L
                    },
                    satisfied = { it },
                )
            assertTrue("Try Again didn't produce a new load start and stop", outcome.satisfied)
        } finally {
            session.unregister(observer)
        }
        return this
    }

    // Poll for the web-content element rather than taking mozClick's single-shot default: navigateToPage only waits for
    // the browser chrome (engineView/URL bar), so a tap can fire before GeckoView has rendered the page body and throw
    // NOT_FOUND. Mirrors the legacy clickPageObject, which waited waitingTimeLong for the item to exist before
    // clicking.
    fun clickPageContent(text: String, timeout: Long = waitingTimeLong): BrowserPage {
        mozClick(BrowserPageSelectors.PAGE_CONTENT(text), policy = WaitPolicy.Poll(timeout))
        return this
    }

    fun clickPageContentIfPresent(text: String): BrowserPage {
        mozClickIfPresent(BrowserPageSelectors.PAGE_CONTENT(text))
        return this
    }

    /**
     * Click a web-content element and wait for [expectedContent] to render, reloading [url] and re-clicking between
     * attempts. Mirrors the legacy clickPageObject retry-with-refresh: a tap can land before GeckoView has wired up the
     * page's DOM handlers, in which case the click is a silent no-op and waiting on the same document never recovers
     * it.
     */
    fun clickPageObjectUntilContent(
        selector: Selector,
        url: String,
        expectedContent: String,
        attempts: Int = 3,
    ): BrowserPage {
        for (attempt in 1..attempts) {
            mozClick(selector)
            try {
                return verifyPageContent(expectedContent)
            } catch (e: AssertionError) {
                if (attempt == attempts) throw e
                Log.i(
                    "BrowserPage",
                    "clickPageObjectUntilContent: '$expectedContent' absent on attempt $attempt, reloading",
                )
                navigateToPage(url, forceNavigation = true)
            }
        }
        return this
    }

    // --- Downloads from a web page ---

    /**
     * Click the download link named [fileName] and wait for the download prompt, reloading [url] between attempts.
     *
     * Mirrors the legacy BrowserRobot.clickDownloadLink, which retried the click three times with a page refresh in
     * between: the link can be tapped before the page is fully interactive, in which case the tap lands but no prompt
     * opens — waiting longer on the same document never helps.
     */
    fun clickDownloadLink(fileName: String, url: String, attempts: Int = 3): BrowserPage {
        for (attempt in 1..attempts) {
            try {
                mozClick(DownloadsSelectors.DOWNLOAD_LINK(fileName))
                mozVerify(DownloadsSelectors.DOWNLOAD_DIALOG_TITLE, timeout = waitingTimeLong)
                return this
            } catch (e: AssertionError) {
                if (attempt == attempts) throw e
                Log.i(
                    "BrowserPage",
                    "clickDownloadLink: no download prompt for '$fileName' on attempt $attempt, reloading",
                )
                navigateToPage(url, forceNavigation = true)
            }
        }
        return this
    }

    /**
     * Assert the full download prompt, not just its title: legacy verifyDownloadPrompt checked the dialog, its Cancel
     * button and its Download button were all displayed.
     */
    fun verifyDownloadPrompt(): BrowserPage {
        mozVerify(DownloadsSelectors.DOWNLOAD_DIALOG_TITLE, timeout = waitingTimeLong)
        mozVerify(DownloadsSelectors.DOWNLOAD_DIALOG_CANCEL_BUTTON)
        mozVerify(DownloadsSelectors.DOWNLOAD_DIALOG_CONFIRM_BUTTON)
        return this
    }

    /** Confirm the download prompt, starting the download. */
    fun clickDownloadPromptConfirmButton(): BrowserPage {
        mozClick(DownloadsSelectors.DOWNLOAD_DIALOG_CONFIRM_BUTTON)
        return this
    }

    fun clickDownloadPDFButton(): BrowserPage {
        // Bug 2081247 to switch to new toolbar for testing
        if (Config.channel.isNightlyOrDebug) {
            mozClick(BrowserPageSelectors.PDF_TOOLS_DOWNLOAD_BUTTON, WaitPolicy.Poll(waitingTime))
            verifyDownloadPrompt()
            clickDownloadPromptConfirmButton()
        } else {
            mozClick(BrowserPageSelectors.PDF_DOWNLOAD_BUTTON)
        }
        return this
    }

    /**
     * Assert the "Download completed" snackbar for [fileName] — the completion text, the "Open" action (tag and label)
     * and the file name itself, as legacy verifyDownloadCompleteSnackbar did.
     */
    fun verifyDownloadCompleteSnackbar(fileName: String): BrowserPage {
        // The snackbar only appears once the file has actually transferred, so this waits on the
        // network, not on rendering.
        mozVerify(DownloadsSelectors.DOWNLOAD_COMPLETE_SNACKBAR, timeout = waitingTimeLong)
        mozVerify(DownloadsSelectors.DOWNLOAD_SNACK_BAR_OPEN_BUTTON)
        mozVerify(DownloadsSelectors.DOWNLOAD_SNACK_BAR_OPEN_ACTION_LABEL)
        mozVerify(DownloadsSelectors.FILE_NAME_TEXT(fileName))
        return this
    }

    /**
     * Assert the "Download in progress" snackbar shown after starting a large download, as legacy
     * verifySnackBarText("Download in progress") did.
     */
    fun verifyDownloadInProgressSnackbar(): BrowserPage {
        mozVerify(DownloadsSelectors.DOWNLOAD_IN_PROGRESS_SNACKBAR, timeout = waitingTimeLong)
        return this
    }

    /**
     * Wait for the download snackbar to auto-dismiss so it stops covering the page before the notification shade is
     * opened. Mirrors legacy DownloadRobot.waitUntilDownloadSnackbarGone.
     */
    fun waitUntilDownloadSnackbarGone(): BrowserPage {
        mozWaitUntilAbsent(DownloadsSelectors.DOWNLOAD_IN_PROGRESS_SNACKBAR, timeout = waitingTimeLong)
        return this
    }

    fun clickSubmitLoginButton(): BrowserPage {
        mozClick(BrowserPageSelectors.SUBMIT_LOGIN_BUTTON)
        return this
    }

    fun verifySaveLoginPromptIsDisplayed(): BrowserPage {
        mozVerify(BrowserPageSelectors.SAVE_LOGIN_PROMPT)
        return this
    }

    fun verifySaveLoginPromptIsNotDisplayed(): BrowserPage {
        mozVerifyElementAbsent(BrowserPageSelectors.SAVE_LOGIN_PROMPT)
        return this
    }

    // --- Strong (generated) password prompt ---

    /** Focus the password field, which offers a strong password when no saved login matches. */
    fun clickPasswordField(): BrowserPage {
        mozVerify(BrowserPageSelectors.PASSWORD_WEB_FIELD, timeout = waitingTimeLong)
        mozClick(BrowserPageSelectors.PASSWORD_WEB_FIELD_CLICKABLE)
        return this
    }

    fun verifyStrongPasswordPromptIsDisplayed(): BrowserPage {
        mozVerify(BrowserPageSelectors.STRONG_PASSWORD_SHEET_TITLE, timeout = waitingTimeLong)
        return this
    }

    /** Raise the generated-password sheet via the "Use strong password" bar; the bar can lag the field focus. */
    fun clickSuggestStrongPasswordBar(attempts: Int = 3): BrowserPage {
        mozVerify(BrowserPageSelectors.PASSWORD_WEB_FIELD, timeout = waitingTimeLong)
        // The bar appears asynchronously after the field takes focus, so re-focus until it shows.
        driveUntil(
            verb = "focus_password_field_for_strong_password_bar",
            selector = BrowserPageSelectors.SUGGEST_STRONG_PASSWORD_BAR,
            attempts = attempts,
            want = true,
            dumpOnFailure = true,
            settle = { SystemClock.sleep(500) },
            step = { mozClick(BrowserPageSelectors.PASSWORD_WEB_FIELD_CLICKABLE) },
        )
        mozClick(BrowserPageSelectors.SUGGEST_STRONG_PASSWORD_BAR)
        return this
    }

    /** Accept the generated password: it is autofilled and the login is saved. */
    fun clickUseStrongPassword(): BrowserPage {
        mozClick(BrowserPageSelectors.STRONG_PASSWORD_USE_PASSWORD_BUTTON)
        mozWaitUntilAbsent(BrowserPageSelectors.STRONG_PASSWORD_SHEET_TITLE, timeout = waitingTimeLong)
        return this
    }

    /** Read the generated password autofilled into the web password field. */
    fun getGeneratedPassword(): String = mozReadText(BrowserPageSelectors.PASSWORD_WEB_FIELD)

    fun verifyUpdateUsernamePromptIsDisplayed(): BrowserPage {
        mozVerify(BrowserPageSelectors.SAVE_LOGIN_PROMPT)
        mozVerify(BrowserPageSelectors.UPDATE_USERNAME_PROMPT_MESSAGE)
        return this
    }

    /**
     * Dismiss the HTTPS-Only interstitial by tapping "Continue to HTTP Site". The button going away only means the
     * interstitial is gone, not that the right page loaded, so callers must assert the result with [verifyWebContent].
     */
    fun continueToHttpSite(): BrowserPage {
        // Tap via the UiObject2 backend (see PAGE_CONTENT_TAP_TARGET); UiObject.click() can spuriously report failure.
        verifyPageContent(HTTPS_ERROR_CONTINUE)
        mozClick(BrowserPageSelectors.PAGE_CONTENT_TAP_TARGET(HTTPS_ERROR_CONTINUE), WaitPolicy.Poll(waitingTime))
        mozWaitUntilAbsent(BrowserPageSelectors.PAGE_CONTENT(HTTPS_ERROR_CONTINUE), timeout = waitingTime)
        return this
    }

    /** Assert the HTTPS-Only interstitial does not reappear, i.e. the session's HTTP exception still applies. */
    fun verifyHttpsOnlyInterstitialAbsent(): BrowserPage {
        // Full waitingTime: a regressed exception repaints the interstitial only after the HTTPS upgrade fails, which
        // can land well after navigateToPage returns and slip past a short window.
        mozVerifyElementStaysAbsent(BrowserPageSelectors.PAGE_CONTENT(HTTPS_ERROR_CONTINUE), timeout = waitingTime)
        return this
    }

    fun verifyOpenLinkInAppPrompt(appName: String): BrowserPage {
        mozVerify(BrowserPageSelectors.OPEN_IN_APP_PROMPT(appName), timeout = waitingTimeLong)
        return this
    }

    fun clickOpenLinkInAppPromptOpenButton(): BrowserPage {
        mozClick(BrowserPageSelectors.OPEN_IN_APP_PROMPT_BUTTON)
        return this
    }

    fun clickStayInBrowserPromptButton(): BrowserPage {
        mozClick(BrowserPageSelectors.STAY_IN_FIREFOX_PROMPT_BUTTON)
        return this
    }

    /**
     * Dismiss the "Stay in / Open in app" prompt if it is showing, otherwise do nothing. The prompt is not guaranteed
     * to appear when opening a PDF link, so this mirrors the legacy clickStayInAppPromptButton, which was guarded by an
     * `if (exists())` no-op.
     */
    fun clickStayInAppPromptButtonIfPresent(): BrowserPage {
        mozClickIfPresent(BrowserPageSelectors.STAY_IN_FIREFOX_PROMPT_BUTTON)
        return this
    }

    // --- Text selection on web content ---

    /**
     * Long-press web-content text to raise the text-selection floating action bar. Waits for the text to render first
     * (a PDF or a freshly loaded page may not be interactive the instant navigation reports done), mirroring the legacy
     * longClickPageObject's waitForExists.
     *
     * Pass [exact] = true to match the full text run exactly instead of by substring. A substring match on a bare word
     * can also resolve to a linked image whose accessible name contains that word -- in pdfForm.pdf the painting is a
     * Wikipedia hyperlink -- and long-pressing the image raises the link context menu instead of the selection bar.
     */
    fun longClickWebContentText(text: String, exact: Boolean = false): BrowserPage {
        val selector =
            if (exact) {
                BrowserPageSelectors.PAGE_CONTENT_EXACT_LONG_PRESS_TARGET(text)
            } else {
                BrowserPageSelectors.PAGE_CONTENT_LONG_PRESS_TARGET(text)
            }
        mozVerify(selector, timeout = waitingTimeLong)
        mozLongClick(selector)
        return this
    }

    /**
     * Click an item on the text-selection floating action bar (e.g. "Select all", "Copy", "Search", "Private Search",
     * "Share"). Ports the legacy top-level clickContextMenuItem, which waited for the item then clicked it by exact
     * text.
     */
    fun clickContextMenuItem(item: String): BrowserPage {
        val selector = BrowserPageSelectors.TEXT_SELECTION_CONTEXT_MENU_ITEM(item)
        mozVerify(selector, timeout = waitingTime)
        mozClick(selector)
        return this
    }

    /**
     * Long-press the display-mode (browser) URL box to raise its context menu. Mirrors the legacy
     * BrowserRobot.longClickToolbar: the URL box renders as several ADDRESSBAR_URL_BOX nodes and only the last
     * (unmerged) is the on-screen one, so this cannot go through mozLongClick's single-node resolution.
     */
    @Suppress("ComposeActionInPageObject")
    fun longClickToolbar(): BrowserPage {
        composeRule.waitForIdle()
        composeRule
            .onAllNodesWithTag(ADDRESSBAR_URL_BOX, useUnmergedTree = true)
            .onLast()
            .assertExists()
            .performTouchInput { longClick() }
        return this
    }

    /**
     * Load [url] by typing into the display-toolbar edit field directly, for use right after a display-mode "Copy"
     * (which leaves navigateToPage's engineView readiness gate unavailable for ~10s). Mirrors the legacy
     * enterURLAndEnterToBrowser.
     */
    fun loadUrlFromToolbar(url: String): BrowserPage {
        mozClick(ToolbarSelectors.TOOLBAR_URL_BOX_UIAUTOMATOR2)
        // mozClear is Immediate, so wait for edit mode before clearing.
        mozVerify(SearchBarSelectors.TOOLBAR_IN_EDIT_MODE, timeout = waitingTime)
        mozClearAndEnterText(url, SearchBarSelectors.TOOLBAR_IN_EDIT_MODE)
        mozPressEnter(SearchBarSelectors.TOOLBAR_IN_EDIT_MODE)
        return this
    }

    /**
     * Assert the tab counter shows [numberOfTabs] open tabs, distinguishing the private ("Private Tabs Open: N") from
     * the normal ("Non-private Tabs Open: N") content description. Ports the legacy BrowserRobot.verifyTabCounter.
     */
    fun verifyTabCounter(numberOfTabs: String, isPrivateBrowsingEnabled: Boolean = false): BrowserPage {
        // Compose (not UIAutomator) content-description: the UIAutomator accessibility tree lags the
        // Compose tree for this counter by seconds, so a UIAutomator check can still read the old count
        // after a new tab has already opened. The Compose tree reflects the new total promptly.
        val selector =
            if (isPrivateBrowsingEnabled) {
                ToolbarSelectors.PRIVATE_TAB_COUNTER_COMPOSE_WITH_COUNT(numberOfTabs)
            } else {
                ToolbarSelectors.TAB_COUNTER_COMPOSE_WITH_COUNT(numberOfTabs)
            }
        mozVerify(selector, timeout = waitingTimeLong)
        return this
    }

    /**
     * Select [webText] on the page and trigger its "Search"/"Private Search" action from the text-selection bar,
     * confirming a new tab actually opened (the counter reaches [expectedTabCount]).
     *
     * The GeckoView text-selection Search action silently no-ops when it fires cold — the item is clickable and the
     * click succeeds, but no tab opens and the page never navigates. A single-shot sequence is therefore flaky (the
     * legacy test leaned on RetryTestRule(3) to paper over it). This re-selects the text and re-triggers the action in
     * place until the new tab appears. It deliberately does NOT reload the page between attempts: the page and its
     * selectable text are still present after a no-op, and a reload's own URL-box click is itself flaky (UiObject.click
     * can return false), which would turn one dead attempt into a corrupted state.
     */
    fun searchSelectedWebText(
        webText: String,
        menuItem: String,
        expectedTabCount: String,
        isPrivateBrowsingEnabled: Boolean,
        attempts: Int = 4,
    ): BrowserPage {
        val counter =
            if (isPrivateBrowsingEnabled) {
                ToolbarSelectors.PRIVATE_TAB_COUNTER_COMPOSE_WITH_COUNT(expectedTabCount)
            } else {
                ToolbarSelectors.TAB_COUNTER_COMPOSE_WITH_COUNT(expectedTabCount)
            }
        for (attempt in 1..attempts) {
            try {
                longClickWebContentText(webText)
                clickContextMenuItem(menuItem)
                // A fired Search opens the tab within a few seconds; a no-op never resolves (the counter
                // stays put even past 25s), so a short per-attempt wait fails fast and lets us re-select
                // rather than burning the whole budget on one dead attempt.
                mozVerify(counter, timeout = waitingTime)
                return this
            } catch (e: AssertionError) {
                if (attempt == attempts) throw e
                Log.i(
                    "BrowserPage",
                    "searchSelectedWebText: '$menuItem' opened no new tab on attempt $attempt, re-selecting",
                )
            }
        }
        return this
    }

    /**
     * Type a username/password into the web login form. Submitting the form GETs to itself, so after the first save the
     * page reloads; typing the next set of credentials while that reload is still in flight silently loses them (and
     * the following submit then re-saves the previous login instead of the new one). Each attempt therefore waits for
     * the reloaded form to be present, enters the credentials, and asserts the username actually stuck — re-entering if
     * the reload wiped it. Mirrors the legacy setPageObjectText (waitForExists + retry-with-refresh) sequence.
     */
    fun setLoginFormCredentials(username: String, password: String, attempts: Int = 4): BrowserPage {
        for (attempt in 1..attempts) {
            mozVerify(BrowserPageSelectors.USERNAME_WEB_FIELD, timeout = waitingTimeLong)
            mozClearAndEnterText(username, BrowserPageSelectors.USERNAME_WEB_FIELD)
            mozClearAndEnterText(password, BrowserPageSelectors.PASSWORD_WEB_FIELD)
            try {
                mozVerify(BrowserPageSelectors.PREFILLED_USERNAME(username), timeout = 3_000)
                return this
            } catch (e: AssertionError) {
                if (attempt == attempts) throw e
                Log.i(
                    "BrowserPage",
                    "setLoginFormCredentials: username '$username' didn't stick on attempt $attempt, re-entering",
                )
            }
        }
        return this
    }

    /**
     * Open the saved-login suggestions bar over the web form's username field. Focusing the field is what summons the
     * bar, but the first focus sometimes autofills the field directly without ever showing it, so we re-focus and
     * retry. Mirrors the legacy BrowserRobot.clickSuggestedLoginsButton, which re-clicked the username field for the
     * same reason.
     */
    fun clickSuggestedLoginsBar(attempts: Int = 3): BrowserPage {
        for (attempt in 1..attempts) {
            mozClick(BrowserPageSelectors.USERNAME_WEB_FIELD)
            try {
                mozVerify(BrowserPageSelectors.SUGGESTED_LOGINS_BAR, timeout = 3_000)
                mozClick(BrowserPageSelectors.SUGGESTED_LOGINS_BAR)
                return this
            } catch (e: AssertionError) {
                if (attempt == attempts) throw e
                Log.i("BrowserPage", "clickSuggestedLoginsBar: bar absent on attempt $attempt, re-focusing username")
            }
        }
        return this
    }

    fun verifyUrl(url: String, timeout: Long = waitingTimeShort): BrowserPage {
        val expectedText = url.replace("http://", "")
        val textMatcher = hasText(expectedText, substring = true, ignoreCase = true)
        try {
            composeRule.waitUntil(timeout) {
                composeRule.onAllNodesWithTag(ADDRESSBAR_URL, useUnmergedTree = true).fetchSemanticsNodes().any {
                    textMatcher.matches(it)
                }
            }
        } catch (_: ComposeTimeoutException) {
            val actual =
                composeRule.onAllNodesWithTag(ADDRESSBAR_URL, useUnmergedTree = true).fetchSemanticsNodes().mapNotNull {
                    it.config.getOrNull(SemanticsProperties.Text)?.joinToString("")
                }
            throw AssertionError("Expected URL to contain '$expectedText' but found: $actual")
        }
        return this
    }

    /**
     * Assert the Gecko engine's font-size factor matches [textSizePercentage], mirroring the legacy
     * checkTextSizeOnWebsite: the accessibility slider ultimately drives engine.settings.fontSizeFactor, so this reads
     * the applied engine setting rather than measuring rendered text. The step math
     * (MIN_VALUE/STEP_SIZE/DECIMAL_CONVERSION) is copied from the legacy accessibility robot.
     */
    fun verifyTextSizeOnWebsite(textSizePercentage: Int): BrowserPage {
        val steps = (textSizePercentage - FONT_SIZE_MIN_VALUE) / FONT_SIZE_STEP_SIZE
        val expectedFactor =
            ((steps * FONT_SIZE_STEP_SIZE) + FONT_SIZE_MIN_VALUE).toFloat() / FONT_SIZE_DECIMAL_CONVERSION
        assertTrue(
            "Text size on website was not set to: $textSizePercentage",
            appContext.components.core.engine.settings.fontSizeFactor == expectedFactor,
        )
        return this
    }

    fun openMainMenu(): BrowserPage {
        mozClick(BrowserPageSelectors.MAIN_MENU_BUTTON)

        return this
    }

    /**
     * Assert the PWA opened in its own task as a standalone app: the current task's top activity is
     * ExternalAppBrowserActivity (mirrors legacy PwaRobot.verifyPwaActivityInCurrentTask). The app-like window chrome
     * (title, icon, custom color) cannot be read via UIAutomator, so the standalone-task check is the verifiable part
     * of "opened as an installed app".
     */
    fun verifyPwaOpenedInStandaloneTask(): BrowserPage {
        assertTrue(
            "The PWA did not open in its own task as a standalone app",
            isExternalAppBrowserActivityInCurrentTask(),
        )
        return this
    }

    // --- Dynamic navigation toolbar ---

    /**
     * Scroll the web content by flinging the screen [times] times. Swiping up flings the page down (which auto-hides
     * the dynamic navigation toolbar); swiping down flings it back up (which brings the toolbar back). This flings the
     * screen from its center rather than swiping the engine view: a swipe that starts at the engine view's bottom edge
     * is grabbed by the system navigation gesture and backgrounds the app. A single fling does not always move the
     * toolbar far enough, so callers fling a few times before asserting.
     */
    fun scrollWebContent(direction: SwipeDirection, times: Int = 3): BrowserPage {
        repeat(times) { mozSwipeScreen(direction) }
        return this
    }

    // --- Address autofill on a web form ---

    // Matches addressForm.html's specific field ids; a differently-shaped address form would need its own fill method.
    fun fillAddressForm(address: AddressDetails): BrowserPage {
        // navigateToPage returns once the engineView widget exists, which is before GeckoView populates the web
        // content into the accessibility tree, so wait for the first field to appear before typing into it
        // (mirrors setLoginFormCredentials' wait on USERNAME_WEB_FIELD).
        mozVerify(BrowserPageSelectors.ADDRESS_STREET_WEB_FIELD, timeout = waitingTimeLong)
        mozClearAndEnterText(address.streetAddress, BrowserPageSelectors.ADDRESS_STREET_WEB_FIELD)
        dismissKnownOverlaysIfPresent()
        mozClearAndEnterText(address.city, BrowserPageSelectors.ADDRESS_CITY_WEB_FIELD)
        mozClearAndEnterText(address.state, BrowserPageSelectors.ADDRESS_STATE_WEB_FIELD)
        mozClearAndEnterText(address.zipCode, BrowserPageSelectors.ADDRESS_ZIP_WEB_FIELD)
        mozClearAndEnterText(address.country, BrowserPageSelectors.ADDRESS_COUNTRY_WEB_FIELD)
        mozClearAndEnterText(address.phoneNumber, BrowserPageSelectors.ADDRESS_TELEPHONE_WEB_FIELD)
        mozClearAndEnterText(address.emailAddress, BrowserPageSelectors.ADDRESS_EMAIL_WEB_FIELD)
        return this
    }

    /**
     * Focus the first interactive field of a freshly-loaded web form. navigateToPage returns once the engineView widget
     * exists, which is before GeckoView populates the page's content into the accessibility tree, so this polls for the
     * field itself before clicking it (mirrors setLoginFormCredentials' wait on USERNAME_WEB_FIELD).
     */
    fun focusWebField(selector: Selector): BrowserPage {
        mozClick(selector, WaitPolicy.Poll(timeout = waitingTimeLong))
        return this
    }

    /** Focus the web address form's street-address field, which triggers the autofill prompt. */
    // No public API to change this device setting from a test.
    @SuppressLint("DiscouragedApi")
    fun clickAddressFormStreetField(): BrowserPage {
        // Android stylus handwriting pops a "Try out your stylus" dialog when a web text field is
        // focused, covering the page and suppressing the autofill prompt. Disable it for the run so
        // the tap behaves like the legacy environment; the dismiss below is a belt-and-suspenders
        // fallback in case the setting doesn't take effect before the first focus.
        try {
            mDevice.executeShellCommand("settings put secure stylus_handwriting_enabled 0")
        } catch (_: Throwable) {}
        focusWebField(BrowserPageSelectors.ADDRESS_STREET_WEB_FIELD)
        dismissKnownOverlaysIfPresent()
        return this
    }

    /**
     * Click the "Select address" header of the autofill prompt.
     *
     * Mirrors the legacy BrowserRobot.clickSelectAddressButton retry that works around
     * https://bugzilla.mozilla.org/show_bug.cgi?id=1816869 — the prompt sometimes fails to surface, so we re-focus
     * other form fields to re-trigger Gecko autofill and retry.
     */
    fun clickSelectAddressButton(): BrowserPage {
        for (i in 1..AUTOFILL_RETRY_COUNT) {
            // Clear any lingering blocking overlay (e.g. stylus prompt) before checking for the prompt.
            dismissKnownOverlaysIfPresent()
            try {
                mozVerify(BrowserPageSelectors.SELECT_ADDRESS_HEADER, timeout = 3_000)
                mozClick(BrowserPageSelectors.SELECT_ADDRESS_HEADER)
                return this
            } catch (e: AssertionError) {
                if (i == AUTOFILL_RETRY_COUNT) throw e
                // bug 1816869: the prompt sometimes fails to surface. Re-focus the street field to
                // re-trigger Gecko autofill (mozClick auto-dismisses a blocking overlay if one appears).
                mozClick(BrowserPageSelectors.ADDRESS_STREET_WEB_FIELD)
            }
        }
        return this
    }

    /** Pick the saved-address suggestion whose row contains [streetAddress]. */
    fun clickAddressSuggestion(streetAddress: String): BrowserPage {
        val suggestion = BrowserPageSelectors.ADDRESS_SUGGESTION(streetAddress)
        mozVerify(suggestion)
        mozClick(suggestion)
        return this
    }

    /** Assert the web street-address field is autofilled with [streetAddress]. */
    fun verifyAutofilledAddress(streetAddress: String): BrowserPage {
        mozVerify(BrowserPageSelectors.AUTOFILLED_STREET_ADDRESS(streetAddress), timeout = waitingTime)
        return this
    }

    // --- Credit card autofill on a web form ---

    /** Focus the web credit card form's card-number field, which triggers the autofill prompt. */
    // No public API to change this device setting from a test.
    @SuppressLint("DiscouragedApi")
    fun clickCreditCardNumberField(): BrowserPage {
        // Same stylus-handwriting overlay as the address form: focusing a web text field pops a
        // "Try out your stylus" dialog that covers the page and suppresses the autofill prompt.
        try {
            mDevice.executeShellCommand("settings put secure stylus_handwriting_enabled 0")
        } catch (_: Throwable) {}
        focusWebField(BrowserPageSelectors.CREDIT_CARD_NUMBER_WEB_FIELD)
        dismissKnownOverlaysIfPresent()
        return this
    }

    /**
     * Click the "Select credit card" header of the autofill prompt.
     *
     * Mirrors [clickSelectAddressButton]'s retry around bug 1816869 — the prompt sometimes fails to surface, so we
     * re-focus the card-number field to re-trigger Gecko autofill and retry.
     */
    fun clickSelectCreditCardButton(): BrowserPage {
        for (i in 1..AUTOFILL_RETRY_COUNT) {
            dismissKnownOverlaysIfPresent()
            try {
                mozVerify(BrowserPageSelectors.SELECT_CREDIT_CARD_HEADER, timeout = 3_000)
                mozClick(BrowserPageSelectors.SELECT_CREDIT_CARD_HEADER)
                return this
            } catch (e: AssertionError) {
                if (i == AUTOFILL_RETRY_COUNT) throw e
                mozClick(BrowserPageSelectors.CREDIT_CARD_NUMBER_WEB_FIELD)
            }
        }
        return this
    }

    /**
     * Long-press the web-content link labelled [linkText] and wait for the context menu to offer [contextMenuItem],
     * refreshing the page and retrying if it does not appear.
     *
     * Mirrors the legacy BrowserRobot.longClickPageObject, whose retry is load-bearing: mozLongClick is single-shot,
     * and a long press that lands before GeckoView has settled opens no menu at all. The legacy fallback between
     * attempts is a three-dot-menu Refresh, reproduced here rather than a swipe or a scroll. The caller still clicks
     * the item; this only guarantees the menu is up.
     */
    fun longClickPageObjectUntilContextMenu(linkText: String, contextMenuItem: String): BrowserPage {
        val link = BrowserPageSelectors.PAGE_LINK(linkText)
        val menuItem = BrowserPageSelectors.CONTEXT_MENU_ITEM(contextMenuItem)
        for (i in 1..CONTEXT_MENU_RETRY_COUNT) {
            try {
                mozVerify(link, timeout = waitingTime)
                mozLongClick(link)
                mozVerify(menuItem, timeout = waitingTimeShort)
                return this
            } catch (e: AssertionError) {
                if (i == CONTEXT_MENU_RETRY_COUNT) throw e
                mozClick(BrowserPageSelectors.MAIN_MENU_BUTTON)
                mozClick(MainMenuSelectors.REFRESH_BUTTON)
                mozVerify(BrowserPageSelectors.ENGINE_VIEW, timeout = waitingTime)
            }
        }
        return this
    }

    /**
     * Assert the web-content long-press context menu raised for a link to another local-host asset: its URL header and
     * the "Open link in new tab", "Open link in private tab", "Copy link" and "Share link" options. Ports the legacy
     * BrowserRobot.verifyContextMenuForLocalHostLinks — a same-host link offers no "Download link", and a non-applink
     * offers no "Open in external app".
     */
    fun verifyContextMenuForLocalHostLinks(linkUrl: String): BrowserPage {
        mozVerify(BrowserPageSelectors.CONTEXT_MENU_LINK_URL(linkUrl))
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_open_link_in_new_tab)
            )
        )
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_open_link_in_private_tab)
            )
        )
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_copy_link)
            )
        )
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_share_link)
            )
        )
        return this
    }

    /**
     * Assert the web-content long-press context menu raised for a link that wraps an image: the URL header plus the
     * four link options ("Open link in new tab", "Open link in private tab", "Copy link", "Share link") and the three
     * image options ("Open image in new tab", "Save image", "Copy image location"). Ports the legacy
     * BrowserRobot.verifyLinkImageContextMenuItems.
     */
    fun verifyLinkImageContextMenuItems(linkUrl: String): BrowserPage {
        mozVerify(BrowserPageSelectors.CONTEXT_MENU_LINK_URL(linkUrl))
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_open_link_in_new_tab)
            )
        )
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_open_link_in_private_tab)
            )
        )
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_copy_link)
            )
        )
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_share_link)
            )
        )
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_open_image_in_new_tab)
            )
        )
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_save_image)
            )
        )
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_copy_image_location)
            )
        )
        return this
    }

    /**
     * Assert the web-content long-press context menu raised for a bare image (no wrapping link): the image URL header
     * plus only the three image options ("Open image in new tab", "Save image", "Copy image location"). Ports the
     * legacy BrowserRobot.verifyNoLinkImageContextMenuItems.
     */
    fun verifyNoLinkImageContextMenuItems(imageUrl: String): BrowserPage {
        mozVerify(BrowserPageSelectors.CONTEXT_MENU_LINK_URL(imageUrl))
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_open_image_in_new_tab)
            )
        )
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_save_image)
            )
        )
        mozVerify(
            BrowserPageSelectors.CONTEXT_MENU_ITEM(
                getStringResource(contextMenuR.string.mozac_feature_contextmenu_copy_image_location)
            )
        )
        return this
    }

    /**
     * Dismiss the open web-content context menu by tapping outside it, then confirm the page is back in view. The menu
     * is a centered, touch-outside-cancelable MaterialAlertDialog, so a tap near the top of the screen lands in the
     * dimmed scrim around it (even the tallest, 8-row link-image menu stays centred and never reaches the top tenth).
     *
     * This follows TestRail 352050's "Tap outside of menu to return to web page" step; the legacy
     * BrowserRobot.dismissContentContextMenu used a device back-press instead.
     */
    fun dismissContextMenuByTappingOutside(): BrowserPage {
        mDevice.click(mDevice.displayWidth / 2, mDevice.displayHeight / 10)
        mozVerify(BrowserPageSelectors.ENGINE_VIEW)
        return this
    }

    /** Assert a snackbar showing the message [text] is displayed, as legacy verifySnackBarText did. */
    fun verifySnackbarText(text: String): BrowserPage {
        mozVerify(BrowserPageSelectors.SNACKBAR_MESSAGE(text))
        return this
    }

    /** Pick the saved-card suggestion whose masked number ends in [lastDigits]. */
    fun clickCreditCardSuggestion(lastDigits: String): BrowserPage {
        val suggestion = BrowserPageSelectors.CREDIT_CARD_SUGGESTION(lastDigits)
        mozVerify(suggestion)
        mozClick(suggestion)
        return this
    }

    /** Assert the web card-number field is autofilled with [number]. */
    fun verifyAutofilledCreditCard(number: String): BrowserPage {
        mozVerify(BrowserPageSelectors.AUTOFILLED_CREDIT_CARD(number), timeout = waitingTime)
        return this
    }

    /**
     * Assert whether screenshots are currently permitted on the app window.
     *
     * Android blocks screen capture whenever the window carries [WindowManager.LayoutParams.FLAG_SECURE]. Fenix sets
     * that flag on the activity window while a private tab is in the foreground and "Allow screenshots in private
     * browsing" is off, and clears it otherwise. Asserting the flag is the deterministic equivalent of trying to take a
     * screenshot, without depending on the flaky OS capture path.
     *
     * @param allowed true expects screenshots permitted (flag absent); false expects them blocked (flag present).
     */
    fun verifyScreenshotsAllowed(allowed: Boolean): BrowserPage {
        val isSecure = composeRule.runOnUiThread {
            (composeRule.activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE) != 0
        }
        assertTrue(
            "Expected screenshots to be " +
                (if (allowed) "allowed (FLAG_SECURE absent)" else "blocked (FLAG_SECURE present)") +
                ", but FLAG_SECURE was ${if (isSecure) "present" else "absent"}",
            isSecure != allowed,
        )
        return this
    }

    private companion object {
        const val HTTPS_ERROR_GO_BACK = "Go Back (Recommended)"
        const val HTTPS_ERROR_CONTINUE = "Continue to HTTP Site"
        const val AUTOFILL_RETRY_COUNT = 3
        const val FONT_SIZE_STEP_SIZE = 5
        const val FONT_SIZE_MIN_VALUE = 50
        const val FONT_SIZE_DECIMAL_CONVERSION = 100f
        const val CONTEXT_MENU_RETRY_COUNT = 3
        const val TRY_AGAIN_TAP_INTERVAL = 1_000L
    }
}
