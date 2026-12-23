/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.onboarding.view

import mozilla.components.service.fxa.manager.AccountState
import mozilla.components.service.fxa.store.SyncState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OnboardingScreenTest {

    @Test
    fun `GIVEN an index within the pages range WHEN resumedPageIndex is called THEN it returns the saved index`() {
        assertEquals(2, resumedPageIndex(pageIndex = 2, pageCount = 4))
    }

    @Test
    fun `GIVEN an index on the first page WHEN resumedPageIndex is called THEN it returns the saved index`() {
        assertEquals(0, resumedPageIndex(pageIndex = 0, pageCount = 4))
    }

    @Test
    fun `GIVEN an index on the last page WHEN resumedPageIndex is called THEN it returns the saved index`() {
        assertEquals(3, resumedPageIndex(pageIndex = 3, pageCount = 4))
    }

    @Test
    fun `GIVEN the number of pages reduced past the index WHEN resumedPageIndex is called THEN it returns the last available page index`() {
        assertEquals(2, resumedPageIndex(pageIndex = 5, pageCount = 3))
    }

    @Test
    fun `GIVEN an index one past the last page WHEN resumedPageIndex is called THEN it returns the last available page index`() {
        assertEquals(3, resumedPageIndex(pageIndex = 4, pageCount = 4))
    }

    @Test
    fun `GIVEN a negative index WHEN resumedPageIndex is called THEN it returns the first page index`() {
        assertEquals(0, resumedPageIndex(pageIndex = -1, pageCount = 4))
    }

    @Test
    fun `GIVEN no pages to display WHEN resumedPageIndex is called THEN it returns the first page index`() {
        assertEquals(0, resumedPageIndex(pageIndex = 3, pageCount = 0))
    }

    @Test
    fun `GIVEN signed in on the sign in sync page WHEN shouldScrollToNextCardFromSignIn is called THEN it returns true`() {
        val pages = listOf(termsOfServicePageUiData, syncPageUiData)

        assertTrue(shouldScrollToNextCardFromSignIn(pages, currentPageIndex = 1, isSignedIn = true))
    }

    @Test
    fun `GIVEN signed in on the pairing sync page WHEN shouldScrollToNextCardFromSignIn is called THEN it returns true`() {
        val pages = listOf(termsOfServicePageUiData, syncPairingPageUiData)

        assertTrue(shouldScrollToNextCardFromSignIn(pages, currentPageIndex = 1, isSignedIn = true))
    }

    @Test
    fun `GIVEN not signed in on the sign in sync page WHEN shouldScrollToNextCardFromSignIn is called THEN it returns false`() {
        val pages = listOf(termsOfServicePageUiData, syncPageUiData)

        assertFalse(shouldScrollToNextCardFromSignIn(pages, currentPageIndex = 1, isSignedIn = false))
    }

    @Test
    fun `GIVEN not signed in on the pairing sync page WHEN shouldScrollToNextCardFromSignIn is called THEN it returns false`() {
        val pages = listOf(termsOfServicePageUiData, syncPairingPageUiData)

        assertFalse(shouldScrollToNextCardFromSignIn(pages, currentPageIndex = 1, isSignedIn = false))
    }

    @Test
    fun `GIVEN signed in on a page that is not a sync page WHEN shouldScrollToNextCardFromSignIn is called THEN it returns false`() {
        val pages = listOf(termsOfServicePageUiData, syncPairingPageUiData)

        assertFalse(shouldScrollToNextCardFromSignIn(pages, currentPageIndex = 0, isSignedIn = true))
    }

    @Test
    fun `GIVEN signed in on the second sync page WHEN shouldScrollToNextCardFromSignIn is called THEN it returns true`() {
        val pages = listOf(syncPageUiData, syncPairingPageUiData)

        assertTrue(shouldScrollToNextCardFromSignIn(pages, currentPageIndex = 1, isSignedIn = true))
    }

    @Test
    fun `GIVEN the current page is the sync sign in page WHEN isSyncPage is called THEN it returns true`() {
        val pages = listOf(termsOfServicePageUiData, syncPageUiData)

        assertTrue(isSyncPage(pagesToDisplay = pages, currentPageIndex = 1))
    }

    @Test
    fun `GIVEN the current page is the pairing sync page WHEN isSyncPage is called THEN it returns true`() {
        val pages = listOf(termsOfServicePageUiData, syncPairingPageUiData)

        assertTrue(isSyncPage(pagesToDisplay = pages, currentPageIndex = 1))
    }

    @Test
    fun `GIVEN the current page is not a sync page WHEN isSyncPage is called THEN it returns false`() {
        val pages = listOf(termsOfServicePageUiData, syncPairingPageUiData)

        assertFalse(isSyncPage(pagesToDisplay = pages, currentPageIndex = 0))
    }

    @Test
    fun `GIVEN an index past the last page WHEN isSyncPage is called THEN it returns false`() {
        val pages = listOf(termsOfServicePageUiData, syncPairingPageUiData)

        assertFalse(isSyncPage(pagesToDisplay = pages, currentPageIndex = 2))
    }

    @Test
    fun `GIVEN actions that complete the card WHEN advancesToNextPage is read THEN it returns true`() {
        val actions =
            listOf(
                OnboardingAction.DefaultBrowser.SkipClicked,
                OnboardingAction.SyncSignIn.SkipClicked,
                OnboardingAction.SyncPairing.SkipClicked,
                OnboardingAction.TermsOfService.AcceptClicked,
                OnboardingAction.MarketingData.ContinueClicked(allowMarketingDataCollection = true),
                OnboardingAction.MarketingData.SkipClicked,
            )

        actions.forEach { action ->
            assertTrue("$action", action.advancesToNextPage)
        }
    }

    @Test
    fun `GIVEN actions handled outside the pager WHEN advancesToNextPage is read THEN it returns false`() {
        val actions =
            listOf(
                OnboardingAction.DefaultBrowser.SetAsDefaultClicked,
                OnboardingAction.SyncSignIn.SignInClicked,
                OnboardingAction.SyncPairing.ScanClicked,
                OnboardingAction.SyncPairing.EmailClicked,
                OnboardingAction.TermsOfService.TermsOfServiceLinkClicked("url"),
                OnboardingAction.TermsOfService.PrivacyNoticeLinkClicked("url"),
                OnboardingAction.TermsOfService.ManagePrivacyPreferencesLinkClicked,
                OnboardingAction.MarketingData.LearnMoreClicked,
                OnboardingAction.MarketingData.OptInToggled(optIn = true),
            )

        actions.forEach { action ->
            assertFalse("$action", action.advancesToNextPage)
        }
    }

    @Test
    fun `GIVEN an authenticated account without a profile WHEN isAccountAuthenticated is called THEN it returns true`() {
        val syncState = SyncState(account = null, accountState = AccountState.Authenticated)
        assertTrue(isAccountAuthenticated(syncState))
    }

    @Test
    fun `GIVEN an account that is not authenticated WHEN isAccountAuthenticated is called THEN it returns false`() {
        val syncState = SyncState(account = null, accountState = AccountState.NotAuthenticated)
        assertFalse(isAccountAuthenticated(syncState))
    }

    @Test
    fun `GIVEN an account with authentication problems WHEN isAccountAuthenticated is called THEN it returns false`() {
        val syncState = SyncState(account = null, accountState = AccountState.AuthenticationProblem)
        assertFalse(isAccountAuthenticated(syncState))
    }

    @Test
    fun `GIVEN Firefox is the default browser WHEN set as default is clicked THEN it advances without dispatching the action`() {
        val actions = mutableListOf<OnboardingAction>()
        var scrollCount = 0

        onCardAction(
            action = OnboardingAction.DefaultBrowser.SetAsDefaultClicked,
            isSetToDefault = true,
            scrollToNextPageOrDismiss = { scrollCount++ },
            onAction = { action -> actions += action },
        )

        assertEquals(1, scrollCount)
        assertTrue(actions.isEmpty())
    }

    @Test
    fun `GIVEN Firefox is not the default browser WHEN set as default is clicked THEN it dispatches the action without advancing`() {
        val actions = mutableListOf<OnboardingAction>()
        var scrollCount = 0

        onCardAction(
            action = OnboardingAction.DefaultBrowser.SetAsDefaultClicked,
            isSetToDefault = false,
            scrollToNextPageOrDismiss = { scrollCount++ },
            onAction = { action -> actions += action },
        )

        assertEquals(0, scrollCount)
        assertEquals(listOf(OnboardingAction.DefaultBrowser.SetAsDefaultClicked), actions)
    }
}
