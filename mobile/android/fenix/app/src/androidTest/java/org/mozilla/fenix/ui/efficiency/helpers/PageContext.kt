/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.helpers

import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.compose.ui.test.junit4.v2.AndroidComposeTestRule as AndroidComposeTestRuleV2
import org.mozilla.fenix.helpers.HomeActivityIntentTestRule
import org.mozilla.fenix.ui.efficiency.navigation.NavigationGraph
import org.mozilla.fenix.ui.efficiency.navigation.NavigationNode
import org.mozilla.fenix.ui.efficiency.navigation.NavigationNodeId
import org.mozilla.fenix.ui.efficiency.navigation.NavigationNodeKind
import org.mozilla.fenix.ui.efficiency.navigation.NavigationNodes
import org.mozilla.fenix.ui.efficiency.navigation.PageCatalog
import org.mozilla.fenix.ui.efficiency.pageObjects.AddToHomeScreenComponent
import org.mozilla.fenix.ui.efficiency.pageObjects.BookmarkSearchPage
import org.mozilla.fenix.ui.efficiency.pageObjects.BookmarksPage
import org.mozilla.fenix.ui.efficiency.pageObjects.BrowserPage
import org.mozilla.fenix.ui.efficiency.pageObjects.CollectionsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.CustomTabsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.DownloadsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.FindInPagePage
import org.mozilla.fenix.ui.efficiency.pageObjects.HistoryPage
import org.mozilla.fenix.ui.efficiency.pageObjects.HomePage
import org.mozilla.fenix.ui.efficiency.pageObjects.MainMenuPage
import org.mozilla.fenix.ui.efficiency.pageObjects.MicrosurveysPage
import org.mozilla.fenix.ui.efficiency.pageObjects.NotificationPage
import org.mozilla.fenix.ui.efficiency.pageObjects.OnboardingPage
import org.mozilla.fenix.ui.efficiency.pageObjects.ProtectionsDashboardPage
import org.mozilla.fenix.ui.efficiency.pageObjects.RecentlyClosedTabsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SearchBarComponent
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsAboutPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsAccessibilityPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsAddonsManagerPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsAdvancedDownloadSettingsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsAdvancedRemoteImprovementsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsAiControlsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsAppIconPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsAutofillPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsCustomizePage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsDataCollectionPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsDeleteBrowsingDataOnQuitPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsDeleteBrowsingDataPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsEnhancedTrackingProtectionExceptionsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsEnhancedTrackingProtectionPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsExperimentsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsHTTPSOnlyModePage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsHomepagePage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsLanguagePage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsLoginExceptionsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsOpenLinksInAppsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsPageSummariesPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsPasswordsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsPrivateBrowsingPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsSavePasswordsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsSavedPasswordsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsSearchAddSearchEnginePage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsSearchDefaultSearchEnginePage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsSearchManageShortcutsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsSearchPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsSiteSettingsAutoplayPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsSiteSettingsExceptionsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsSiteSettingsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsSiteSettingsPermissionsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsTabsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsTranslationsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.SettingsTurnOnSyncPage
import org.mozilla.fenix.ui.efficiency.pageObjects.ShareOverlayPage
import org.mozilla.fenix.ui.efficiency.pageObjects.ShortcutsPage
import org.mozilla.fenix.ui.efficiency.pageObjects.StoriesPage
import org.mozilla.fenix.ui.efficiency.pageObjects.TabDrawerPage
import org.mozilla.fenix.ui.efficiency.pageObjects.TabHistoryPage
import org.mozilla.fenix.ui.efficiency.pageObjects.ToolbarComponent
import org.mozilla.fenix.ui.efficiency.pageObjects.UnifiedTrustPanelPage
import org.mozilla.fenix.ui.efficiency.pageObjects.WebCompatReporterPage

/** Composes the page catalog, readiness oracles, and one isolated navigation graph for a running test. */
class PageContext(val composeRule: AndroidComposeTestRule<HomeActivityIntentTestRule, *>) {
    // Let's make sure we have them in a lexicographic order
    val addToHomescreen = AddToHomeScreenComponent(composeRule)
    val bookmarkSearch = BookmarkSearchPage(composeRule)
    val bookmarks = BookmarksPage(composeRule)
    val browserPage = BrowserPage(composeRule)
    val collections = CollectionsPage(composeRule)
    val customTabs = CustomTabsPage(composeRule)
    val downloads = DownloadsPage(composeRule)
    val findInPage = FindInPagePage(composeRule)
    val history = HistoryPage(composeRule)
    val home = HomePage(composeRule)
    val mainMenu = MainMenuPage(composeRule)
    val microsurveys = MicrosurveysPage(composeRule)
    val notification = NotificationPage(composeRule)
    val onboarding = OnboardingPage(composeRule)
    val protectionsDashboard = ProtectionsDashboardPage(composeRule)

    // ReaderViewPage is intentionally NOT registered here. The reader-view appearance controls are a
    // transient overlay reachable only on a reader-capable page via the toolbar toggle + Customize
    // Reader View menu item, which the navigation graph cannot express. Registering it would make the
    // reachability suite fail. Tests drive that sequence explicitly and instantiate ReaderViewPage locally.
    val recentlyClosedTabs = RecentlyClosedTabsPage(composeRule)
    val searchBar = SearchBarComponent(composeRule)
    val settings = SettingsPage(composeRule)
    val settingsAbout = SettingsAboutPage(composeRule)
    val settingsAiControls = SettingsAiControlsPage(composeRule)
    val settingsAccessibility = SettingsAccessibilityPage(composeRule)
    val settingsAddonsManager = SettingsAddonsManagerPage(composeRule)
    val settingsAdvancedDownloadSettings = SettingsAdvancedDownloadSettingsPage(composeRule)
    val settingsAdvancedRemoteImprovements = SettingsAdvancedRemoteImprovementsPage(composeRule)
    val settingsAppIcon = SettingsAppIconPage(composeRule)
    val settingsAutofill = SettingsAutofillPage(composeRule)
    val settingsCustomize = SettingsCustomizePage(composeRule)
    val settingsDataCollection = SettingsDataCollectionPage(composeRule)
    val settingsDeleteBrowsingData = SettingsDeleteBrowsingDataPage(composeRule)
    val settingsDeleteBrowsingDataOnQuit = SettingsDeleteBrowsingDataOnQuitPage(composeRule)
    val settingsEnhancedTrackingProtection = SettingsEnhancedTrackingProtectionPage(composeRule)
    val settingsEnhancedTrackingProtectionExceptions = SettingsEnhancedTrackingProtectionExceptionsPage(composeRule)
    val settingsExperiments = SettingsExperimentsPage(composeRule)
    val settingsHomepage = SettingsHomepagePage(composeRule)
    val settingsHTTPSOnlyMode = SettingsHTTPSOnlyModePage(composeRule)
    val settingsLanguage = SettingsLanguagePage(composeRule)
    val settingsLoginExceptions = SettingsLoginExceptionsPage(composeRule)
    val settingsOpenLinksInApps = SettingsOpenLinksInAppsPage(composeRule)
    val settingsPageSummaries = SettingsPageSummariesPage(composeRule)
    val settingsPasswords = SettingsPasswordsPage(composeRule)
    val settingsPrivateBrowsing = SettingsPrivateBrowsingPage(composeRule)
    val settingsSavePasswords = SettingsSavePasswordsPage(composeRule)
    val settingsSavedPasswords = SettingsSavedPasswordsPage(composeRule)
    val settingsSearch = SettingsSearchPage(composeRule)
    val settingsSearchAddSearchEngine = SettingsSearchAddSearchEnginePage(composeRule)
    val settingsSearchDefaultSearchEngine = SettingsSearchDefaultSearchEnginePage(composeRule)
    val settingsSearchManageShortcuts = SettingsSearchManageShortcutsPage(composeRule)
    val settingsSiteSettings = SettingsSiteSettingsPage(composeRule)
    val settingsSiteSettingsAutoplay = SettingsSiteSettingsAutoplayPage(composeRule)
    val settingsSiteSettingsPermissions = SettingsSiteSettingsPermissionsPage(composeRule)
    val settingsSiteSettingsExceptions = SettingsSiteSettingsExceptionsPage(composeRule)
    val settingsTabs = SettingsTabsPage(composeRule)
    val settingsTranslations = SettingsTranslationsPage(composeRule)
    val settingsTurnOnSync = SettingsTurnOnSyncPage(composeRule)
    val shareOverlay = ShareOverlayPage(composeRule)
    val shortcuts = ShortcutsPage(composeRule)
    val stories = StoriesPage(composeRule)
    val tabDrawer = TabDrawerPage(composeRule)
    val tabHistory = TabHistoryPage(composeRule)
    val toolbar = ToolbarComponent(composeRule)
    val unifiedTrustPanel = UnifiedTrustPanelPage(composeRule)
    val webCompatReporter = WebCompatReporterPage(composeRule)

    val navigationGraph: NavigationGraph

    init {
        val pages =
            PageCatalog.discoverNavigablePages().map { pageRef ->
                val page = pageRef.getter(this)
                check(page.declaredReadinessProfiles() == PageReadinessProfile.entries.toSet()) {
                    "${page.pageName} must declare every page readiness profile"
                }
                page
            }
        val nodes =
            pages.mapTo(mutableSetOf()) {
                NavigationNode(NavigationNodeId(it.pageName), NavigationNodeKind.PAGE)
            } + setOf(NavigationNodes.APP_ENTRY, NavigationNodes.GOOGLE_PLAY)
        val builder = NavigationGraph.Builder(nodes)
        pages.forEach { page ->
            page.registerNavigation(builder)
            builder.registerCheckpointVerifier(page.pageName, page::waitForNavigationCheckpoint)
        }
        navigationGraph = builder.build()
        pages.forEach { it.bindNavigationGraph(navigationGraph) }
    }

    fun initTestRule(
        skipOnboarding: Boolean = true,
        isPageLoadTranslationsPromptEnabled: Boolean = false,
    ): AndroidComposeTestRule<HomeActivityIntentTestRule, *> {
        return AndroidComposeTestRuleV2(
            HomeActivityIntentTestRule(
                skipOnboarding = skipOnboarding,
                isPageLoadTranslationsPromptEnabled = isPageLoadTranslationsPromptEnabled,
            )
        ) {
            it.activity
        }
    }
}
