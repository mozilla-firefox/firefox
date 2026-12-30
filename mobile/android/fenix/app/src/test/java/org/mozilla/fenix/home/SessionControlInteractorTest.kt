/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home

import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import mozilla.components.feature.tab.collections.Tab
import mozilla.components.feature.tab.collections.TabCollection
import mozilla.components.feature.top.sites.TopSite
import mozilla.components.service.pocket.PocketStory
import org.junit.Before
import org.junit.Test
import org.mozilla.fenix.browser.browsingmode.BrowsingMode
import org.mozilla.fenix.components.appstate.AppState
import org.mozilla.fenix.home.bookmarks.Bookmark
import org.mozilla.fenix.home.bookmarks.controller.BookmarksController
import org.mozilla.fenix.home.logo.TrackingProtectionController
import org.mozilla.fenix.home.pocket.PocketRecommendedStoriesCategory
import org.mozilla.fenix.home.pocket.controller.PocketStoriesController
import org.mozilla.fenix.home.pocket.controller.StoriesImpressionSource
import org.mozilla.fenix.home.privatebrowsing.controller.PrivateBrowsingController
import org.mozilla.fenix.home.recentsyncedtabs.RecentSyncedTab
import org.mozilla.fenix.home.recentsyncedtabs.controller.RecentSyncedTabController
import org.mozilla.fenix.home.recenttabs.controller.RecentTabController
import org.mozilla.fenix.home.recentvisits.controller.RecentVisitsController
import org.mozilla.fenix.home.search.HomeSearchController
import org.mozilla.fenix.home.sessioncontrol.DefaultSessionControlController
import org.mozilla.fenix.home.sessioncontrol.SessionControlInteractor
import org.mozilla.fenix.home.sports.LiveMatchRefreshSource
import org.mozilla.fenix.home.sports.SportsWidgetController
import org.mozilla.fenix.home.sports.SportsWidgetView
import org.mozilla.fenix.home.termsofuse.PrivacyNoticeBannerController
import org.mozilla.fenix.home.toolbar.ToolbarController
import org.mozilla.fenix.home.topsites.AddShortcutEntryPoint
import org.mozilla.fenix.home.topsites.AddShortcutSource
import org.mozilla.fenix.home.topsites.controller.TopSiteController

class SessionControlInteractorTest {

    private val controller: DefaultSessionControlController = mockk(relaxed = true)
    private val recentTabController: RecentTabController = mockk(relaxed = true)
    private val recentSyncedTabController: RecentSyncedTabController = mockk(relaxed = true)
    private val bookmarksController: BookmarksController = mockk(relaxed = true)
    private val pocketStoriesController: PocketStoriesController = mockk(relaxed = true)
    private val privateBrowsingController: PrivateBrowsingController = mockk(relaxed = true)
    private val toolbarController: ToolbarController = mockk(relaxed = true)
    private val homeSearchController: HomeSearchController = mockk(relaxed = true)
    private val topSiteController: TopSiteController = mockk(relaxed = true)
    private val privacyNoticeBannerController: PrivacyNoticeBannerController = mockk(relaxed = true)
    private val trackingProtectionController: TrackingProtectionController = mockk(relaxed = true)
    private val sportsWidgetController: SportsWidgetController = mockk(relaxed = true)

    // Note: the recent visits tests are handled in [RecentVisitsInteractorTest] and [RecentVisitsControllerTest]
    private val recentVisitsController: RecentVisitsController = mockk(relaxed = true)

    private lateinit var interactor: SessionControlInteractor

    @Before
    fun setup() {
        interactor =
            SessionControlInteractor(
                controller,
                recentTabController,
                recentSyncedTabController,
                bookmarksController,
                recentVisitsController,
                pocketStoriesController,
                privateBrowsingController,
                toolbarController,
                homeSearchController,
                topSiteController,
                privacyNoticeBannerController,
                trackingProtectionController,
                sportsWidgetController,
            )
    }

    @Test
    fun onCollectionOpenTabClicked() {
        val tab: Tab = mockk(relaxed = true)
        interactor.onCollectionOpenTabClicked(tab)
        verify { controller.handleCollectionOpenTabClicked(tab) }
    }

    @Test
    fun onCollectionOpenTabsTapped() {
        val collection: TabCollection = mockk(relaxed = true)
        interactor.onCollectionOpenTabsTapped(collection)
        verify { controller.handleCollectionOpenTabsTapped(collection) }
    }

    @Test
    fun onCollectionRemoveTab() {
        val collection: TabCollection = mockk(relaxed = true)
        val tab: Tab = mockk(relaxed = true)
        interactor.onCollectionRemoveTab(collection, tab)
        verify { controller.handleCollectionRemoveTab(collection, tab) }
    }

    @Test
    fun onCollectionShareTabsClicked() {
        val collection: TabCollection = mockk(relaxed = true)
        interactor.onCollectionShareTabsClicked(collection)
        verify { controller.handleCollectionShareTabsClicked(collection) }
    }

    @Test
    fun onDeleteCollectionTapped() {
        val collection: TabCollection = mockk(relaxed = true)
        interactor.onDeleteCollectionTapped(collection)
        verify { controller.handleDeleteCollectionTapped(collection) }
    }

    @Test
    fun onPrivateBrowsingLearnMoreClicked() {
        interactor.onLearnMoreClicked()
        verify { privateBrowsingController.handleLearnMoreClicked() }
    }

    @Test
    fun onToggleCollectionExpanded() {
        val collection: TabCollection = mockk(relaxed = true)
        interactor.onToggleCollectionExpanded(collection, true)
        verify { controller.handleToggleCollectionExpanded(collection, true) }
    }

    @Test
    fun onNavigateSearch() {
        interactor.onNavigateSearch()
        verify { toolbarController.handleNavigateSearch() }
    }

    @Test
    fun onHomeContentFocusedWhileSearchIsActive() {
        interactor.onHomeContentFocusedWhileSearchIsActive()
        verify { homeSearchController.handleHomeContentFocusedWhileSearchIsActive() }
    }

    @Test
    fun onRecentTabClicked() {
        val tabId = "tabId"
        interactor.onRecentTabClicked(tabId)
        verify { recentTabController.handleRecentTabClicked(tabId) }
    }

    @Test
    fun `WHEN onSportsWidgetMatchesAndResultsClicked is called THEN handleSportsWidgetMatchesAndResultsClicked is called`() {
        interactor.onSportsWidgetMatchesAndResultsClicked(SportsWidgetView.MATCHES)
        verify { sportsWidgetController.handleSportsWidgetMatchesAndResultsClicked(SportsWidgetView.MATCHES) }
    }

    @Test
    fun `WHEN onSportsWidgetMatchClicked is called THEN handleSportsWidgetMatchClicked is called`() {
        interactor.onSportsWidgetMatchClicked()
        verify { sportsWidgetController.handleSportsWidgetMatchClicked() }
    }

    @Test
    fun `WHEN onSportsWidgetWallpapersClicked is called THEN handleSportsWidgetWallpapersClicked is called`() {
        interactor.onSportsWidgetWallpapersClicked(SportsWidgetView.MATCHES)
        verify { sportsWidgetController.handleSportsWidgetWallpapersClicked(SportsWidgetView.MATCHES) }
    }

    @Test
    fun `WHEN onSportsWidgetShareClicked is called THEN handleSportsWidgetShareClicked is called`() {
        interactor.onSportsWidgetShareClicked(label = "FA Cup", view = SportsWidgetView.MATCHES)
        verify {
            sportsWidgetController.handleSportsWidgetShareClicked(label = "FA Cup", view = SportsWidgetView.MATCHES)
        }
    }

    @Test
    fun `WHEN onSportsWidgetRemoveClicked is called THEN handleSportsWidgetRemoved is called`() {
        interactor.onSportsWidgetRemoveClicked(SportsWidgetView.MATCHES)
        verify { sportsWidgetController.handleSportsWidgetRemoved(SportsWidgetView.MATCHES) }
    }

    @Test
    fun `WHEN onSportsWidgetFullCalendarClicked is called THEN handleSportsWidgetFullCalendarClicked is called`() {
        interactor.onSportsWidgetFullCalendarClicked()
        verify { sportsWidgetController.handleSportsWidgetFullCalendarClicked() }
    }

    @Test
    fun `WHEN onSportsWidgetShown is called THEN handleSportsWidgetShown is called`() {
        interactor.onSportsWidgetShown()
        verify { sportsWidgetController.handleSportsWidgetShown() }
    }

    @Test
    fun `WHEN onSportsWidgetOnboardingShown is called THEN handleSportsWidgetOnboardingShown is called`() {
        interactor.onSportsWidgetOnboardingShown()
        verify { sportsWidgetController.handleSportsWidgetOnboardingShown() }
    }

    @Test
    fun `WHEN onSportsWidgetRefreshClicked is called THEN handleSportsWidgetRefreshClicked is called`() {
        interactor.onSportsWidgetRefreshClicked(LiveMatchRefreshSource.LIVE_MATCH_CARD_ERROR_BUTTON)
        verify {
            sportsWidgetController.handleSportsWidgetRefreshClicked(LiveMatchRefreshSource.LIVE_MATCH_CARD_ERROR_BUTTON)
        }
    }

    @Test
    fun `WHEN onSportsWidgetGetStartedClicked is called THEN handleSportsWidgetGetStartedClicked is called`() {
        interactor.onSportsWidgetGetStartedClicked()
        verify { sportsWidgetController.handleSportsWidgetGetStartedClicked() }
    }

    @Test
    fun `WHEN onSportsWidgetCloseClicked is called THEN handleSportsWidgetOnboardingCloseClicked is called`() {
        interactor.onSportsWidgetOnboardingCloseClicked()
        verify { sportsWidgetController.handleSportsWidgetOnboardingCloseClicked() }
    }

    @Test
    fun `WHEN recent synced tab is clicked THEN the tab is handled`() {
        val tab: RecentSyncedTab = mockk()
        interactor.onRecentSyncedTabClicked(tab)

        verify { recentSyncedTabController.handleRecentSyncedTabClick(tab) }
    }

    @Test
    fun `WHEN recent synced tabs show all is clicked THEN show all synced tabs is handled`() {
        interactor.onSyncedTabShowAllClicked()

        verify { recentSyncedTabController.handleSyncedTabShowAllClicked() }
    }

    @Test
    fun `WHEN a bookmark is clicked THEN the selected bookmark is handled`() {
        val bookmark = Bookmark()

        interactor.onBookmarkClicked(bookmark)
        verify { bookmarksController.handleBookmarkClicked(bookmark) }
    }

    @Test
    fun `WHEN Show All bookmarks button is clicked THEN the click is handled`() {
        interactor.onShowAllBookmarksClicked()
        verify { bookmarksController.handleShowAllBookmarksClicked() }
    }

    @Test
    fun `WHEN private mode button is clicked THEN the click is handled`() {
        val newMode = BrowsingMode.Private

        interactor.onPrivateModeButtonClicked(newMode)
        verify { privateBrowsingController.handlePrivateModeButtonClicked(newMode) }
    }

    @Test
    fun `WHEN onSettingsClicked is called THEN handleTopSiteSettingsClicked is called`() {
        interactor.onSettingsClicked()
        verify { topSiteController.handleTopSiteSettingsClicked() }
    }

    @Test
    fun `WHEN onSponsorPrivacyClicked is called THEN handleSponsorPrivacyClicked is called`() {
        interactor.onSponsorPrivacyClicked()
        verify { topSiteController.handleSponsorPrivacyClicked() }
    }

    @Test
    fun `WHEN a top site is long clicked THEN the click is handled`() {
        val topSite: TopSite = mockk()
        interactor.onTopSiteLongClicked(topSite)
        verify { topSiteController.handleTopSiteLongClicked(topSite) }
    }

    @Test
    fun `WHEN save top site is called THEN handle the save action in the controller`() {
        val topSite = TopSite.Pinned(id = 1L, title = "Mozilla", url = "mozilla.org", createdAt = 0L)

        interactor.onSaveTopSite(topSite = topSite, title = "Firefox", url = "firefox.com")

        verify { topSiteController.handleSaveTopSite(topSite = topSite, title = "Firefox", url = "firefox.com") }
    }

    @Test
    fun `WHEN save shortcut is called THEN handle the save action in the controller`() {
        interactor.onSaveShortcut(
            title = "Firefox",
            url = "firefox.com",
            source = AddShortcutSource.MANUAL,
            entryPoint = AddShortcutEntryPoint.HOMEPAGE,
        )
        verify {
            topSiteController.handleSaveShortcut(
                title = "Firefox",
                url = "firefox.com",
                source = AddShortcutSource.MANUAL,
                entryPoint = AddShortcutEntryPoint.HOMEPAGE,
            )
        }
    }

    @Test
    fun `GIVEN a PocketStoriesInteractor WHEN a story is shown THEN handle it in a PocketStoriesController`() {
        val shownStory: PocketStory = mockk()
        val storyPosition = Triple(1, 2, 3)

        interactor.onStoryShown(shownStory, storyPosition)

        verify { pocketStoriesController.handleStoryShown(shownStory, storyPosition) }
    }

    @Test
    fun `GIVEN a PocketStoriesInteractor WHEN stories are shown THEN handle it in a PocketStoriesController`() {
        val shownStories: List<PocketStory> = emptyList()

        interactor.onStoriesShown(shownStories, StoriesImpressionSource.HOMEPAGE)

        verify {
            pocketStoriesController.handleStoriesShown(shownStories, StoriesImpressionSource.HOMEPAGE)
        }
    }

    @Test
    fun `GIVEN a PocketStoriesInteractor WHEN a category is clicked THEN handle it in a PocketStoriesController`() {
        val clickedCategory: PocketRecommendedStoriesCategory = mockk()

        interactor.onCategoryClicked(clickedCategory)

        verify { pocketStoriesController.handleCategoryClick(clickedCategory) }
    }

    @Test
    fun `GIVEN a PocketStoriesInteractor WHEN a story is clicked THEN handle it in a PocketStoriesController`() {
        val clickedStory: PocketStory = mockk()
        val storyPosition = Triple(1, 2, 3)

        interactor.onStoryClicked(clickedStory, storyPosition, StoriesImpressionSource.HOMEPAGE)

        verify {
            pocketStoriesController.handleStoryClicked(
                clickedStory,
                storyPosition,
                StoriesImpressionSource.HOMEPAGE,
            )
        }
    }

    @Test
    fun reportSessionMetrics() {
        val appState: AppState = mockk(relaxed = true)
        every { appState.bookmarks } returns emptyList()
        interactor.reportSessionMetrics(appState)
        verify { controller.handleReportSessionMetrics(appState) }
    }

    @Test
    fun `WHEN the privacy report is tapped THEN tracking protection controller handles the action`() {
        interactor.onPrivacyReportTapped()

        verify { trackingProtectionController.handleProtectionStatusPillClicked() }
    }

    @Test
    fun `WHEN the privacy report is removed THEN tracking protection controller handles the action`() {
        interactor.onPrivacyReportRemoved()

        verify { trackingProtectionController.handleProtectionStatusPillRemoved() }
    }
}
