/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.onboarding.view

import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import mozilla.components.compose.base.theme.Theme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.theme.FirefoxTheme

@RunWith(AndroidJUnit4::class)
class OnboardingContentTest {

    @get:Rule val composeTestRule = createComposeRule()

    private var pages by mutableStateOf(listOf(termsOfServicePageUiData, syncPageUiData))
    private lateinit var pagerState: PagerState
    private lateinit var coroutineScope: CoroutineScope

    @Test
    fun `GIVEN a page count larger than the pages list WHEN composed THEN it does not crash`() {
        setContent(pageCount = { pages.size + 1 })

        composeTestRule.onNodeWithText(termsOfServicePageUiData.title).assertExists()
    }

    @Test
    fun `GIVEN onboarding is displayed WHEN a page appended and the pager scrolls to it THEN the new page is displayed`() {
        setContent(pageCount = { pages.size })

        composeTestRule.runOnIdle { pages = pages + syncPairingPageUiData }
        composeTestRule.runOnIdle { coroutineScope.launch { pagerState.scrollToPage(2) } }

        composeTestRule.onNodeWithText(syncPairingPageUiData.title).assertExists()
    }

    private fun setContent(pageCount: () -> Int) {
        composeTestRule.setContent {
            coroutineScope = rememberCoroutineScope()
            pagerState = rememberPagerState(pageCount = pageCount)

            FirefoxTheme(Theme.Light) {
                OnboardingContent(
                    pagesToDisplay = pages,
                    pagerState = pagerState,
                    onMakeFirefoxDefaultClick = {},
                    onMakeFirefoxDefaultSkipClick = {},
                    onSignInButtonClick = {},
                    onSignInSkipClick = {},
                    onSyncPairingScanClick = {},
                    onSyncPairingEmailClick = {},
                    onSyncPairingSkipClick = {},
                    termsOfServiceEventHandler = object : OnboardingTermsOfServiceEventHandler {},
                    onAgreeAndConfirmTermsOfService = {},
                    onMarketingOptInToggle = {},
                    onMarketingDataLearnMoreClick = {},
                    onMarketingDataContinueClick = {},
                    onMarketingDataSkipClick = {},
                )
            }
        }
    }
}
