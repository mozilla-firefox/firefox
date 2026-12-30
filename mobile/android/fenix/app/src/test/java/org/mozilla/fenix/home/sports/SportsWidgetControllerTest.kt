/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.sports

import android.net.Uri
import androidx.navigation.NavController
import androidx.navigation.NavDirections
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import io.mockk.verify
import kotlin.test.Test
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.test.StandardTestDispatcher
import mozilla.components.concept.engine.prompt.ShareData
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Rule
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.FootballWidget
import org.mozilla.fenix.R
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.share.ShareSource
import org.mozilla.fenix.components.usecases.FenixBrowserUseCases
import org.mozilla.fenix.components.usecases.ShareUseCases
import org.mozilla.fenix.helpers.FenixGleanTestRule
import org.mozilla.fenix.home.HomeFragmentDirections
import org.mozilla.fenix.utils.Settings
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
class SportsWidgetControllerTest {

    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    private lateinit var appStore: AppStore
    private lateinit var navController: NavController
    private lateinit var fenixBrowserUseCases: FenixBrowserUseCases
    private lateinit var settings: Settings
    private lateinit var shareUseCases: ShareUseCases
    private val thumbnailUri: Uri = mockk()
    private var thumbnailCreations = 0
    private val testDispatcher = StandardTestDispatcher()
    private lateinit var controller: SportsWidgetController

    @Before
    fun setup() {
        appStore = mockk(relaxed = true)
        navController = mockk(relaxed = true)
        fenixBrowserUseCases = mockk(relaxed = true)
        settings = mockk(relaxed = true)
        shareUseCases = mockk(relaxed = true)

        every { navController.currentDestination } returns
            mockk {
                every { id } returns R.id.homeFragment
            }

        controller =
            SportsWidgetController(
                appStore = appStore,
                navController = navController,
                fenixBrowserUseCases = fenixBrowserUseCases,
                shareUseCases = shareUseCases,
                settings = settings,
                shareTitle = SHARE_TITLE,
                createShareThumbnail = {
                    thumbnailCreations++
                    thumbnailUri
                },
                scope = CoroutineScope(testDispatcher),
            )
    }

    @Config(sdk = [34])
    @Test
    fun `GIVEN the system share sheet is used WHEN handleSportsWidgetShareClicked is called THEN share the matches page with the label and thumbnail`() {
        every { settings.nativeShareSheetEnabled } returns true

        controller.handleSportsWidgetShareClicked(label = LABEL, view = SportsWidgetView.MATCHES)
        testDispatcher.scheduler.advanceUntilIdle()

        verify {
            shareUseCases.shareItems(
                items =
                    listOf(ShareData(title = SHARE_TITLE, text = LABEL, url = WREXHAM_MATCHES_URL, private = false)),
                source = ShareSource.HOME,
                subject = SHARE_TITLE,
                thumbnailUri = thumbnailUri,
                text = LABEL,
                navigateToShareFragment = any(),
            )
        }
    }

    @Config(sdk = [34])
    @Test
    fun `GIVEN the native share sheet is disabled WHEN handleSportsWidgetShareClicked is called THEN share without creating a thumbnail`() {
        every { settings.nativeShareSheetEnabled } returns false

        controller.handleSportsWidgetShareClicked(label = LABEL, view = SportsWidgetView.MATCHES)
        testDispatcher.scheduler.advanceUntilIdle()

        assertEquals(0, thumbnailCreations)
        verify {
            shareUseCases.shareItems(
                items = any(),
                source = ShareSource.HOME,
                subject = SHARE_TITLE,
                thumbnailUri = null,
                text = LABEL,
                navigateToShareFragment = any(),
            )
        }
    }

    @Config(sdk = [33])
    @Test
    fun `GIVEN the system share sheet is not supported WHEN handleSportsWidgetShareClicked is called THEN share without creating a thumbnail`() {
        every { settings.nativeShareSheetEnabled } returns true

        controller.handleSportsWidgetShareClicked(label = LABEL, view = SportsWidgetView.MATCHES)
        testDispatcher.scheduler.advanceUntilIdle()

        assertEquals(0, thumbnailCreations)
        verify {
            shareUseCases.shareItems(
                items = any(),
                source = ShareSource.HOME,
                subject = SHARE_TITLE,
                thumbnailUri = null,
                text = LABEL,
                navigateToShareFragment = any(),
            )
        }
    }

    @Test
    fun `GIVEN the system share sheet is not used WHEN handleSportsWidgetShareClicked is called THEN navigate to the share fragment`() {
        every { settings.nativeShareSheetEnabled } returns false
        val navigateToShareFragment = slot<() -> Unit>()
        every {
            shareUseCases.shareItems(
                items = any(),
                source = any(),
                subject = any(),
                thumbnailUri = any(),
                text = any(),
                navigateToShareFragment = capture(navigateToShareFragment),
            )
        } answers { navigateToShareFragment.captured() }
        val directions = slot<NavDirections>()

        controller.handleSportsWidgetShareClicked(label = LABEL, view = SportsWidgetView.MATCHES)
        testDispatcher.scheduler.advanceUntilIdle()

        verify { navController.navigate(capture(directions), null) }
        assertEquals(R.id.action_global_shareFragment, directions.captured.actionId)
        assertEquals(0, thumbnailCreations)
    }

    @Test
    fun `GIVEN homepage as a new tab is disabled WHEN handleSportsWidgetMatchesAndResultsClicked is called THEN open the matches page in a new tab`() {
        every { settings.enableHomepageAsNewTab } returns false

        controller.handleSportsWidgetMatchesAndResultsClicked(view = SportsWidgetView.MATCHES)

        verify {
            navController.navigate(R.id.browserFragment)
            fenixBrowserUseCases.loadUrlOrSearch(
                searchTermOrURL = WREXHAM_MATCHES_URL,
                newTab = true,
                private = false,
            )
        }
    }

    @Test
    fun `GIVEN homepage as a new tab is enabled WHEN handleSportsWidgetMatchesAndResultsClicked is called THEN open the matches page in the homepage tab`() {
        every { settings.enableHomepageAsNewTab } returns true

        controller.handleSportsWidgetMatchesAndResultsClicked(view = SportsWidgetView.MATCHES)

        verify {
            navController.navigate(R.id.browserFragment)
            fenixBrowserUseCases.loadUrlOrSearch(
                searchTermOrURL = WREXHAM_MATCHES_URL,
                newTab = false,
                private = false,
            )
        }
    }

    @Test
    fun `GIVEN homepage as a new tab is disabled WHEN handleSportsWidgetMatchClicked is called THEN open the matches page in a new tab`() {
        every { settings.enableHomepageAsNewTab } returns false

        controller.handleSportsWidgetMatchClicked()

        verify {
            navController.navigate(R.id.browserFragment)
            fenixBrowserUseCases.loadUrlOrSearch(
                searchTermOrURL = WREXHAM_MATCHES_URL,
                newTab = true,
                private = false,
            )
        }
    }

    @Test
    fun `GIVEN homepage as a new tab is enabled WHEN handleSportsWidgetMatchClicked is called THEN open the matches page in the homepage tab`() {
        every { settings.enableHomepageAsNewTab } returns true

        controller.handleSportsWidgetMatchClicked()

        verify {
            navController.navigate(R.id.browserFragment)
            fenixBrowserUseCases.loadUrlOrSearch(
                searchTermOrURL = WREXHAM_MATCHES_URL,
                newTab = false,
                private = false,
            )
        }
    }

    @Test
    fun `WHEN handleSportsWidgetWallpapersClicked is called THEN navigate to the wallpaper settings`() {
        controller.handleSportsWidgetWallpapersClicked(view = SportsWidgetView.MATCHES)

        verify {
            navController.navigate(
                HomeFragmentDirections.actionGlobalWallpaperSettingsFragment(),
                null,
            )
        }
    }

    @Test
    fun `WHEN handleSportsWidgetRemoved is called THEN navigate to home settings`() {
        controller.handleSportsWidgetRemoved(view = SportsWidgetView.MATCHES)

        verify {
            navController.navigate(
                HomeFragmentDirections.actionGlobalHomeSettingsFragment(),
                null,
            )
        }
    }

    @Test
    fun `WHEN handleSportsWidgetOnboardingCloseClicked is called THEN dismiss the onboarding and hide the widget`() {
        controller.handleSportsWidgetOnboardingCloseClicked()

        verify { settings.shouldShowWrexhamWidgetOnboarding = false }
        verify {
            appStore.dispatch(AppAction.SportsWidgetAction.OnboardingVisibilityChanged(shouldShowOnboarding = false))
        }

        verify { settings.showHomepageWrexhamWidget = false }
        verify { appStore.dispatch(AppAction.SportsWidgetAction.VisibilityChanged(false)) }
    }

    @Test
    fun `WHEN handleSportsWidgetRefreshClicked is called THEN delegate to App Store`() {
        controller.handleSportsWidgetRefreshClicked(source = LiveMatchRefreshSource.LIVE_MATCH_CARD_ERROR_BUTTON)

        verify {
            appStore.dispatch(
                AppAction.SportsWidgetAction.RefreshRequested(LiveMatchRefreshSource.LIVE_MATCH_CARD_ERROR_BUTTON)
            )
        }
    }

    @Test
    fun `GIVEN homepage as a new tab is enabled WHEN handleSportsWidgetFullCalendarClicked is called THEN open the full calendar page in the homepage tab`() {
        every { settings.enableHomepageAsNewTab } returns true

        controller.handleSportsWidgetFullCalendarClicked()

        verify {
            navController.navigate(R.id.browserFragment)
            fenixBrowserUseCases.loadUrlOrSearch(
                searchTermOrURL = WREXHAM_FULL_CALENDAR_URL,
                newTab = false,
                private = false,
            )
        }
    }

    @Test
    fun `GIVEN homepage as a new tab is disabled WHEN handleSportsWidgetFullCalendarClicked is called THEN open the full calendar page in a new tab`() {
        every { settings.enableHomepageAsNewTab } returns false

        controller.handleSportsWidgetFullCalendarClicked()

        verify {
            navController.navigate(R.id.browserFragment)
            fenixBrowserUseCases.loadUrlOrSearch(
                searchTermOrURL = WREXHAM_FULL_CALENDAR_URL,
                newTab = true,
                private = false,
            )
        }
    }

    @Test
    fun `WHEN handleSportsWidgetGetStartedClicked is called THEN dismiss the onboarding`() {
        controller.handleSportsWidgetGetStartedClicked()

        verify { settings.shouldShowWrexhamWidgetOnboarding = false }
        verify {
            appStore.dispatch(AppAction.SportsWidgetAction.OnboardingVisibilityChanged(shouldShowOnboarding = false))
        }
    }

    @Test
    fun `WHEN handleSportsWidgetFullCalendarClicked is called THEN record a full calendar clicked event`() {
        assertNull(FootballWidget.fullCalendarClicked.testGetValue())

        controller.handleSportsWidgetFullCalendarClicked()

        val events = FootballWidget.fullCalendarClicked.testGetValue()!!
        assertEquals(1, events.size)
        assertEquals(FootballClub.WREXHAM.value, events.single().extra?.get("club"))
    }

    @Test
    fun `WHEN handleSportsWidgetMatchesAndResultsClicked is called from the matches view THEN record a corresponding menu item clicked event`() {
        assertNull(FootballWidget.menuItemClicked.testGetValue())

        controller.handleSportsWidgetMatchesAndResultsClicked(view = SportsWidgetView.MATCHES)

        assertMenuItemClickedRecorded(item = SportsWidgetMenuItem.RESULTS, view = SportsWidgetView.MATCHES)
    }

    @Test
    fun `WHEN handleSportsWidgetMatchesAndResultsClicked is called from the offboarding view THEN record a corresponding menu item clicked event`() {
        assertNull(FootballWidget.menuItemClicked.testGetValue())

        controller.handleSportsWidgetMatchesAndResultsClicked(view = SportsWidgetView.OFFBOARDING)

        assertMenuItemClickedRecorded(item = SportsWidgetMenuItem.RESULTS, view = SportsWidgetView.OFFBOARDING)
    }

    @Test
    fun `WHEN handleSportsWidgetWallpapersClicked is called from the matches view THEN record a corresponding menu item clicked event`() {
        assertNull(FootballWidget.menuItemClicked.testGetValue())

        controller.handleSportsWidgetWallpapersClicked(view = SportsWidgetView.MATCHES)

        assertMenuItemClickedRecorded(item = SportsWidgetMenuItem.WALLPAPERS, view = SportsWidgetView.MATCHES)
    }

    @Test
    fun `WHEN handleSportsWidgetWallpapersClicked is called from the offboarding view THEN record a corresponding menu item clicked event`() {
        assertNull(FootballWidget.menuItemClicked.testGetValue())

        controller.handleSportsWidgetWallpapersClicked(view = SportsWidgetView.OFFBOARDING)

        assertMenuItemClickedRecorded(item = SportsWidgetMenuItem.WALLPAPERS, view = SportsWidgetView.OFFBOARDING)
    }

    @Test
    fun `WHEN handleSportsWidgetShareClicked is called from the matches view THEN record a corresponding menu item clicked event`() {
        assertNull(FootballWidget.menuItemClicked.testGetValue())

        controller.handleSportsWidgetShareClicked(label = LABEL, view = SportsWidgetView.MATCHES)

        assertMenuItemClickedRecorded(item = SportsWidgetMenuItem.SHARE, view = SportsWidgetView.MATCHES)
    }

    @Test
    fun `WHEN handleSportsWidgetShareClicked is called from the offboarding view THEN record a corresponding menu item clicked event`() {
        assertNull(FootballWidget.menuItemClicked.testGetValue())

        controller.handleSportsWidgetShareClicked(label = LABEL, view = SportsWidgetView.OFFBOARDING)

        assertMenuItemClickedRecorded(item = SportsWidgetMenuItem.SHARE, view = SportsWidgetView.OFFBOARDING)
    }

    @Test
    fun `WHEN handleSportsWidgetRemoved is called from the matches view THEN record a corresponding menu item clicked event`() {
        assertNull(FootballWidget.menuItemClicked.testGetValue())

        controller.handleSportsWidgetRemoved(view = SportsWidgetView.MATCHES)

        assertMenuItemClickedRecorded(item = SportsWidgetMenuItem.REMOVE, view = SportsWidgetView.MATCHES)
    }

    @Test
    fun `WHEN handleSportsWidgetRemoved is called from the offboarding view THEN record a corresponding menu item clicked event`() {
        assertNull(FootballWidget.menuItemClicked.testGetValue())

        controller.handleSportsWidgetRemoved(view = SportsWidgetView.OFFBOARDING)

        assertMenuItemClickedRecorded(item = SportsWidgetMenuItem.REMOVE, view = SportsWidgetView.OFFBOARDING)
    }

    @Test
    fun `WHEN handleSportsWidgetOnboardingShown is called THEN record an onboarding shown event`() {
        assertNull(FootballWidget.onboardingShown.testGetValue())

        controller.handleSportsWidgetOnboardingShown()

        val events = FootballWidget.onboardingShown.testGetValue()!!
        assertEquals(1, events.size)
        assertEquals(FootballClub.WREXHAM.value, events.single().extra?.get("club"))
    }

    @Test
    fun `WHEN handleSportsWidgetGetStartedClicked is called THEN record an onboarding get started event`() {
        assertNull(FootballWidget.onboardingGetStartedClicked.testGetValue())

        controller.handleSportsWidgetGetStartedClicked()

        val events = FootballWidget.onboardingGetStartedClicked.testGetValue()!!
        assertEquals(1, events.size)
        assertEquals(FootballClub.WREXHAM.value, events.single().extra?.get("club"))
    }

    @Test
    fun `WHEN handleSportsWidgetOnboardingCloseClicked is called THEN record an onboarding dismissed event`() {
        assertNull(FootballWidget.onboardingCloseClicked.testGetValue())

        controller.handleSportsWidgetOnboardingCloseClicked()

        val events = FootballWidget.onboardingCloseClicked.testGetValue()!!
        assertEquals(1, events.size)
        assertEquals(FootballClub.WREXHAM.value, events.single().extra?.get("club"))
    }

    @Test
    fun `WHEN handleSportsWidgetMatchClicked is called THEN record a match clicked event`() {
        assertNull(FootballWidget.matchClicked.testGetValue())

        controller.handleSportsWidgetMatchClicked()

        val events = FootballWidget.matchClicked.testGetValue()!!
        assertEquals(1, events.size)
        assertEquals(FootballClub.WREXHAM.value, events.single().extra?.get("club"))
        assertNull(FootballWidget.menuItemClicked.testGetValue())
    }

    @Test
    fun `WHEN handleSportsWidgetShown is called THEN record a shown event`() {
        assertNull(FootballWidget.shown.testGetValue())

        controller.handleSportsWidgetShown()

        val events = FootballWidget.shown.testGetValue()!!
        assertEquals(1, events.size)
        assertEquals(FootballClub.WREXHAM.value, events.single().extra?.get("club"))
    }

    private fun assertMenuItemClickedRecorded(
        item: SportsWidgetMenuItem,
        view: SportsWidgetView,
    ) {
        val events = FootballWidget.menuItemClicked.testGetValue()!!
        assertEquals(1, events.size)
        val extra = events.single().extra
        assertEquals(FootballClub.WREXHAM.value, extra?.get("club"))
        assertEquals(view.value, extra?.get("view"))
        assertEquals(item.value, extra?.get("item"))
    }

    private companion object {
        const val SHARE_TITLE = "Firefox - Wrexham AFC"
        const val LABEL = "Moz Cup"
    }
}
