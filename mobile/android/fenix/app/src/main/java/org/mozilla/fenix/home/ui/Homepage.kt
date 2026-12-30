/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.ui

import androidx.annotation.VisibleForTesting
import androidx.compose.foundation.Image
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.dimensionResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mozilla.components.compose.base.modifier.thenConditional
import mozilla.components.compose.base.modifier.verticalFadingEdges
import mozilla.components.compose.base.theme.Theme
import mozilla.components.feature.top.sites.TopSite
import mozilla.components.support.ktx.android.net.hostWithoutCommonPrefixes
import mozilla.components.ui.icons.R as iconsR
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.fenix.GleanMetrics.History
import org.mozilla.fenix.GleanMetrics.HomeBookmarks
import org.mozilla.fenix.GleanMetrics.RecentlyVisitedHomepage
import org.mozilla.fenix.R
import org.mozilla.fenix.components.appstate.AppAction.ShortcutAction
import org.mozilla.fenix.components.appstate.setup.checklist.SetupChecklistState
import org.mozilla.fenix.components.components
import org.mozilla.fenix.compose.MessageCard
import org.mozilla.fenix.compose.home.HomeSectionHeader
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.home.bookmarks.Bookmark
import org.mozilla.fenix.home.bookmarks.interactor.BookmarksInteractor
import org.mozilla.fenix.home.bookmarks.view.Bookmarks
import org.mozilla.fenix.home.bookmarks.view.BookmarksMenuItem
import org.mozilla.fenix.home.collections.Collections
import org.mozilla.fenix.home.collections.CollectionsMigrationPromoCard
import org.mozilla.fenix.home.collections.CollectionsMigrationPromoSource
import org.mozilla.fenix.home.collections.CollectionsState
import org.mozilla.fenix.home.collections.migration.CollectionsMigrationCardAction
import org.mozilla.fenix.home.collections.migration.CollectionsMigrationCardAction.ViewTabGroupsClicked
import org.mozilla.fenix.home.fake.FakeHomepagePreview
import org.mozilla.fenix.home.interactor.HomepageInteractor
import org.mozilla.fenix.home.recentsyncedtabs.view.RecentSyncedTab
import org.mozilla.fenix.home.recenttabs.RecentTab
import org.mozilla.fenix.home.recenttabs.interactor.RecentTabInteractor
import org.mozilla.fenix.home.recenttabs.view.RecentTabMenuItem
import org.mozilla.fenix.home.recenttabs.view.RecentTabs
import org.mozilla.fenix.home.recentvisits.RecentlyVisitedItem
import org.mozilla.fenix.home.recentvisits.RecentlyVisitedItem.RecentHistoryGroup
import org.mozilla.fenix.home.recentvisits.RecentlyVisitedItem.RecentHistoryHighlight
import org.mozilla.fenix.home.recentvisits.interactor.RecentVisitsInteractor
import org.mozilla.fenix.home.recentvisits.view.RecentVisitMenuItem
import org.mozilla.fenix.home.recentvisits.view.RecentlyVisited
import org.mozilla.fenix.home.sessioncontrol.CollectionInteractor
import org.mozilla.fenix.home.sessioncontrol.MessageCardInteractor
import org.mozilla.fenix.home.setup.ui.SetupChecklist
import org.mozilla.fenix.home.sports.ui.SportsWidget
import org.mozilla.fenix.home.store.HeaderState
import org.mozilla.fenix.home.store.HomepageState
import org.mozilla.fenix.home.store.MiddleSearchState
import org.mozilla.fenix.home.store.NimbusMessageState
import org.mozilla.fenix.home.store.RecentSyncedTabSectionState
import org.mozilla.fenix.home.termsofuse.PrivacyNoticeBanner
import org.mozilla.fenix.home.termsofuse.PrivacyNoticeBannerInteractor
import org.mozilla.fenix.home.topsites.AddShortcutEntryPoint
import org.mozilla.fenix.home.topsites.AddShortcutSource
import org.mozilla.fenix.home.topsites.DialogState
import org.mozilla.fenix.home.topsites.PopularSite
import org.mozilla.fenix.home.topsites.TopSiteColors
import org.mozilla.fenix.home.topsites.TopSiteState
import org.mozilla.fenix.home.topsites.TopSites
import org.mozilla.fenix.home.topsites.interactor.TopSiteInteractor
import org.mozilla.fenix.home.topsites.toPopularSite
import org.mozilla.fenix.home.topsites.ui.AddShortcutBottomSheet
import org.mozilla.fenix.home.topsites.ui.AddShortcutDialog
import org.mozilla.fenix.home.topsites.ui.EditShortcutDialog
import org.mozilla.fenix.home.ui.HomepageTestTag.HOMEPAGE
import org.mozilla.fenix.messaging.MessageController
import org.mozilla.fenix.theme.FirefoxTheme
import org.mozilla.fenix.trackingprotection.TrackersBlockedCard
import org.mozilla.fenix.utils.isLargeScreenSize
import org.mozilla.fenix.wallpapers.WallpaperTheme

@VisibleForTesting internal const val POPULAR_SITES_TO_SHOW = 8

/**
 * Top level composable for the homepage.
 *
 * @param state State representing the homepage.
 * @param middleSearchPinState [MiddleSearchPinState] of the middle search bar, which holds the scroll state of the
 *   homepage content.
 * @param interactor [HomepageInteractor] for interactions with the homepage UI.
 * @param onCollectionsMigrationCardAction Invoked with the [CollectionsMigrationCardAction] to dispatch.
 * @param onTopSitesItemBound Invoked during the composition of a top site item.
 * @param modifier [Modifier] to be applied to the layout.
 * @param contentFadeLength Distance over which the scrollable content fades out at its top and bottom edges, or null
 *   for no fade. Once the middle search bar is pinned, the top fade starts below it.
 */
@Suppress("LongMethod", "CyclomaticComplexMethod", "CognitiveComplexMethod")
@Composable
internal fun Homepage(
    state: HomepageState,
    middleSearchPinState: MiddleSearchPinState,
    interactor: HomepageInteractor,
    onCollectionsMigrationCardAction: (CollectionsMigrationCardAction) -> Unit,
    onTopSitesItemBound: () -> Unit,
    modifier: Modifier = Modifier,
    contentFadeLength: Dp? = null,
) {
    val browsingModeChanged = interactor::onPrivateModeButtonClicked
    var shortcutsDialogState by remember { mutableStateOf<DialogState>(DialogState.Closed) }
    val fadeLengthPx = with(LocalDensity.current) { contentFadeLength?.toPx() ?: 0f }
    val isSearchBarOverlaid by
        remember(middleSearchPinState, fadeLengthPx) {
            derivedStateOf { middleSearchPinState.isOverlaid(fadeLengthPx) }
        }

    LaunchedEffect(state.middleSearchState.isShown) {
        if (!state.middleSearchState.isShown) {
            middleSearchPinState.reset()
        }
    }

    Box(modifier = modifier.fillMaxSize()) {
        Column(
            modifier =
                (contentFadeLength?.let { fadeLength ->
                        Modifier.verticalFadingEdges(
                            fadeLength = fadeLength,
                            topFadeStart = { middleSearchPinState.topFadeStart },
                        )
                    } ?: Modifier)
                    .fillMaxSize()
                    .semantics {
                        testTagsAsResourceId = true
                        testTag = HOMEPAGE
                    }
                    .pointerInput(state.isSearchInProgress) {
                        if (state.isSearchInProgress) {
                            awaitEachGesture {
                                awaitFirstDown(false, PointerEventPass.Initial)
                                interactor.onHomeContentFocusedWhileSearchIsActive()
                            }
                        }
                    }
                    .verticalScroll(middleSearchPinState.scrollState),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (state is HomepageState.Normal) {
                BannerCardSection(
                    shouldShowPrivacyNoticeBanner = state.shouldShowPrivacyNoticeBanner,
                    nimbusMessage = state.nimbusMessage,
                    privacyNoticeBannerInteractor = interactor,
                    messageCardInteractor = interactor,
                )
            }

            HomepageHeader(
                browsingMode = state.browsingMode,
                showStoriesButton = state.headerState.showStoriesButton,
                showButtons = state.headerState.showButtons,
                browsingModeChanged = browsingModeChanged,
                onStoriesTapped = { interactor.onDiscoverMoreClicked() },
            )

            if (state.firstFrameDrawn) {
                with(state) {
                    when (this) {
                        is HomepageState.Private -> {
                            Image(
                                painter = painterResource(id = iconsR.drawable.mozac_ic_private_mode_circle_fill_72),
                                contentDescription = null,
                                modifier =
                                    Modifier.thenConditional(
                                            Modifier.padding(vertical = FirefoxTheme.layout.space.static50)
                                        ) {
                                            middleSearchState.isShown
                                        }
                                        .size(40.dp),
                            )

                            if (middleSearchState.isShown) {
                                Spacer(Modifier.height(FirefoxTheme.layout.space.static400))

                                MiddleSearchBar(
                                    pinState = middleSearchPinState,
                                    isReplacedByOverlay = isSearchBarOverlaid,
                                    onClick = interactor::onNavigateSearch,
                                )

                                Spacer(Modifier.height(FirefoxTheme.layout.space.static400))
                            } else {
                                Spacer(Modifier.height(FirefoxTheme.layout.space.static500))
                            }

                            PrivateBrowsingDescription(onLearnMoreClick = interactor::onLearnMoreClicked)
                        }

                        is HomepageState.Normal -> {
                            val context = LocalContext.current

                            if (middleSearchState.isShown) {
                                MiddleSearchBar(
                                    pinState = middleSearchPinState,
                                    isReplacedByOverlay = isSearchBarOverlaid,
                                    onClick = interactor::onNavigateSearch,
                                )

                                Spacer(Modifier.height(FirefoxTheme.layout.space.static500))
                            }

                            if (topSiteState != null) {
                                TopSitesSection(
                                    state = topSiteState,
                                    interactor = interactor,
                                    onTopSitesItemBound = onTopSitesItemBound,
                                    onAddShortcutClicked = {
                                        context.components.appStore.dispatch(
                                            ShortcutAction.AddShortcutSheetShown(
                                                entryPoint = AddShortcutEntryPoint.HOMEPAGE
                                            )
                                        )
                                        shortcutsDialogState = DialogState.AddShortcutBottomSheet
                                    },
                                    onEditTopSiteClicked = { topSite ->
                                        shortcutsDialogState = DialogState.EditShortcut(topSite = topSite)
                                    },
                                )
                            }

                            if (showPrivacyReport) {
                                TrackersBlockedCard(
                                    trackersBlockedCount = trackersBlockedCount,
                                    onPrivacyReportTapped = interactor::onPrivacyReportTapped,
                                    onRemove = interactor::onPrivacyReportRemoved,
                                    modifier = Modifier.padding(top = FirefoxTheme.layout.space.static200),
                                )
                            }

                            if (sportsWidgetState.isShown) {
                                SportsWidget(
                                    state = sportsWidgetState,
                                    modifier = Modifier.padding(top = FirefoxTheme.layout.space.static500),
                                    onFullCalendarClicked = interactor::onSportsWidgetFullCalendarClicked,
                                    onRefresh = interactor::onSportsWidgetRefreshClicked,
                                    onMatchClicked = interactor::onSportsWidgetMatchClicked,
                                    onMatchesAndResults = interactor::onSportsWidgetMatchesAndResultsClicked,
                                    onWallpapers = interactor::onSportsWidgetWallpapersClicked,
                                    onShare = interactor::onSportsWidgetShareClicked,
                                    onRemove = interactor::onSportsWidgetRemoveClicked,
                                    onShown = interactor::onSportsWidgetShown,
                                    onOnboardingShown = interactor::onSportsWidgetOnboardingShown,
                                    onGetStartedClicked = interactor::onSportsWidgetGetStartedClicked,
                                    onOnboardingCloseClicked = interactor::onSportsWidgetOnboardingCloseClicked,
                                )
                            }

                            MaybeAddSetupChecklist(setupChecklistState, interactor)

                            if (recentTabs != null) {
                                RecentTabsSection(
                                    interactor = interactor,
                                    recentTabs = recentTabs,
                                )

                                when (val syncedTabState = recentSyncedTabSectionState) {
                                    RecentSyncedTabSectionState.Gone -> Unit
                                    RecentSyncedTabSectionState.Loading,
                                    is RecentSyncedTabSectionState.Visible -> {
                                        val syncedTab = (syncedTabState as? RecentSyncedTabSectionState.Visible)?.tab
                                        Box(
                                            modifier =
                                                Modifier.padding(
                                                    start = horizontalMargin,
                                                    end = horizontalMargin,
                                                    top = verticalMargin,
                                                )
                                        ) {
                                            RecentSyncedTab(
                                                tab = syncedTab,
                                                buttonBackgroundColor =
                                                    if (syncedTab != null) {
                                                        WallpaperTheme.buttonBackgroundColor
                                                    } else {
                                                        MaterialTheme.colorScheme.surfaceContainerHighest
                                                    },
                                                buttonTextColor = WallpaperTheme.buttonTextColor,
                                                isPerDeviceSyncCopyEnabled = isPerDeviceSyncCopyEnabled,
                                                onRecentSyncedTabClick = interactor::onRecentSyncedTabClicked,
                                                onSeeAllSyncedTabsButtonClick = interactor::onSyncedTabShowAllClicked,
                                                onRemoveSyncedTab = interactor::onRemovedRecentSyncedTab,
                                            )
                                        }
                                    }
                                }
                            }

                            if (bookmarks != null) {
                                BookmarksSection(
                                    bookmarks = bookmarks,
                                    interactor = interactor,
                                )
                            }

                            if (recentlyVisited != null) {
                                RecentlyVisitedSection(
                                    recentVisits = recentlyVisited,
                                    interactor = interactor,
                                )
                            }

                            CollectionsSection(
                                collectionsState = collectionsState,
                                interactor = interactor,
                                onCollectionsMigrationCardAction = onCollectionsMigrationCardAction,
                            )

                            Spacer(Modifier.height(bottomPadding.dp))

                            val popularSites = observePopularSites(topSites = topSiteState?.topSites)

                            when (val dialogState = shortcutsDialogState) {
                                DialogState.AddShortcutBottomSheet -> {
                                    AddShortcutBottomSheet(
                                        popularSites = popularSites,
                                        onDismiss = { shortcutsDialogState = DialogState.Closed },
                                        onAddWebsiteClicked = {
                                            context.components.appStore.dispatch(ShortcutAction.AddWebsiteDialogShown)
                                            shortcutsDialogState = DialogState.AddShortcut
                                        },
                                        onAddPopularSiteClick = { site ->
                                            interactor.onSaveShortcut(
                                                title = site.title,
                                                url = site.url,
                                                source = AddShortcutSource.POPULAR,
                                                entryPoint = AddShortcutEntryPoint.HOMEPAGE,
                                            )
                                            shortcutsDialogState = DialogState.Closed
                                        },
                                    )
                                }

                                DialogState.AddShortcut -> {
                                    AddShortcutDialog(
                                        onDismiss = { shortcutsDialogState = DialogState.Closed },
                                        onConfirm = { title, url ->
                                            interactor.onSaveShortcut(
                                                title = title,
                                                url = url,
                                                source = AddShortcutSource.MANUAL,
                                                entryPoint = AddShortcutEntryPoint.HOMEPAGE,
                                            )
                                            shortcutsDialogState = DialogState.Closed
                                        },
                                    )
                                }

                                is DialogState.EditShortcut -> {
                                    EditShortcutDialog(
                                        topSite = dialogState.topSite,
                                        onDismiss = { shortcutsDialogState = DialogState.Closed },
                                        onConfirm = { title, url ->
                                            interactor.onSaveTopSite(
                                                topSite = dialogState.topSite,
                                                title = title,
                                                url = url,
                                            )
                                            shortcutsDialogState = DialogState.Closed
                                        },
                                    )
                                }

                                DialogState.Closed -> Unit
                            }
                        }
                    }
                }
            }
        }

        if (state.firstFrameDrawn && state.middleSearchState.isShown && isSearchBarOverlaid) {
            MiddleSearchBarOverlay(
                pinState = middleSearchPinState,
                onClick = interactor::onNavigateSearch,
            )
        }
    }
}

/**
 * The middle [SearchBar] laid out in the scrollable homepage content, which reports its position to [pinState].
 *
 * @param pinState [MiddleSearchPinState] of the middle search bar.
 * @param isReplacedByOverlay Whether [MiddleSearchBarOverlay] is drawn in its place, in which case this one is
 *   invisible and hidden from accessibility services.
 * @param onClick Invoked when the user clicks on the search bar.
 */
@Composable
private fun MiddleSearchBar(
    pinState: MiddleSearchPinState,
    isReplacedByOverlay: Boolean,
    onClick: () -> Unit,
) {
    SearchBar(
        modifier =
            Modifier.onPlaced { pinState.onPlaced(it.positionInParent().y.roundToInt(), it.size.height) }
                .thenConditional(Modifier.alpha(0f).clearAndSetSemantics {}) { isReplacedByOverlay }
                .padding(horizontal = horizontalMargin),
        onClick = onClick,
    )
}

/**
 * The middle [SearchBar] drawn over the scrollable homepage content, so that it isn't faded, at the position of
 * [MiddleSearchBar] until it is pinned to the top.
 *
 * @param pinState [MiddleSearchPinState] of the middle search bar.
 * @param onClick Invoked when the user clicks on the search bar.
 */
@Composable
private fun BoxScope.MiddleSearchBarOverlay(
    pinState: MiddleSearchPinState,
    onClick: () -> Unit,
) {
    Box(modifier = Modifier.matchParentSize().clipToBounds()) {
        SearchBar(
            modifier =
                Modifier.align(Alignment.TopCenter)
                    .offset { IntOffset(x = 0, y = pinState.overlayOffset) }
                    .padding(horizontal = horizontalMargin),
            onClick = onClick,
        )
    }
}

@Composable
private fun MaybeAddSetupChecklist(
    setupChecklistState: SetupChecklistState?,
    interactor: HomepageInteractor,
) {
    val isTabletDevice = LocalContext.current.isLargeScreenSize()
    if (!isTabletDevice && setupChecklistState != null && setupChecklistState.isVisible) {
        SetupChecklist(
            setupChecklistState = setupChecklistState,
            interactor = interactor,
        )
    }
}

@Composable
private fun BannerCardSection(
    shouldShowPrivacyNoticeBanner: Boolean,
    nimbusMessage: NimbusMessageState?,
    privacyNoticeBannerInteractor: PrivacyNoticeBannerInteractor,
    messageCardInteractor: MessageCardInteractor,
) {
    if (shouldShowPrivacyNoticeBanner) {
        Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static150))

        PrivacyNoticeBanner(
            modifier = Modifier.padding(horizontal = FirefoxTheme.layout.space.static200),
            interactor = privacyNoticeBannerInteractor,
        )
    }
    nimbusMessage?.apply {
        LaunchedEffect(messageId) { messageCardInteractor.onMessageDisplayed(messageId) }

        Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static150))

        MessageCard(
            messageCardState = cardState,
            modifier = Modifier.padding(horizontal = FirefoxTheme.layout.space.static200),
            onClick = {
                messageCardInteractor.onMessageClicked(
                    messageId,
                    MessageController.ActionName.PRIMARY_BUTTON,
                    action,
                )
            },
            onCloseButtonClick = { messageCardInteractor.onMessageClosedClicked(messageId) },
        )
    }
}

@Composable
private fun TopSitesSection(
    state: TopSiteState,
    interactor: TopSiteInteractor,
    onTopSitesItemBound: () -> Unit,
    onAddShortcutClicked: () -> Unit,
    onEditTopSiteClicked: (topSite: TopSite) -> Unit,
) {
    TopSites(
        state = state,
        interactor = interactor,
        onTopSitesItemBound = onTopSitesItemBound,
        onAddShortcutClicked = onAddShortcutClicked,
        onEditTopSiteClicked = onEditTopSiteClicked,
    )
}

@Composable
private fun RecentTabsSection(
    interactor: RecentTabInteractor,
    recentTabs: List<RecentTab>,
) {
    Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static500))

    Column(modifier = Modifier.padding(horizontal = horizontalMargin)) {
        HomeSectionHeader(headerText = stringResource(R.string.recent_tabs_header_2))

        Spacer(Modifier.height(FirefoxTheme.layout.space.static200))

        RecentTabs(
            recentTabs = recentTabs,
            onRecentTabClick = { interactor.onRecentTabClicked(it) },
            menuItems =
                listOf(
                    RecentTabMenuItem(
                        title = stringResource(id = R.string.recent_tab_menu_item_remove),
                        onClick = interactor::onRemoveRecentTab,
                    )
                ),
        )
    }
}

@Composable
private fun BookmarksSection(
    bookmarks: List<Bookmark>,
    interactor: BookmarksInteractor,
) {
    LaunchedEffect(Unit) {
        HomeBookmarks.shown.record(NoExtras())
    }

    Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static500))

    HomeSectionHeader(
        headerText = stringResource(R.string.home_bookmarks_title),
        modifier = Modifier.padding(horizontal = horizontalMargin),
        description = stringResource(R.string.home_bookmarks_show_all_content_description),
        onButtonClick = interactor::onShowAllBookmarksClicked,
    )

    Spacer(Modifier.height(FirefoxTheme.layout.space.static200))

    Bookmarks(
        bookmarks = bookmarks,
        menuItems =
            listOf(
                BookmarksMenuItem(
                    stringResource(id = R.string.home_bookmarks_menu_item_remove),
                    onClick = interactor::onBookmarkRemoved,
                )
            ),
        onBookmarkClick = interactor::onBookmarkClicked,
    )
}

@Composable
private fun RecentlyVisitedSection(
    recentVisits: List<RecentlyVisitedItem>,
    interactor: RecentVisitsInteractor,
) {
    Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static500))

    Box(modifier = Modifier.padding(horizontal = horizontalMargin)) {
        HomeSectionHeader(
            headerText = stringResource(R.string.history_metadata_header_2),
            description = stringResource(R.string.past_explorations_show_all_content_description_2),
            onButtonClick = interactor::onHistoryShowAllClicked,
        )
    }

    Spacer(Modifier.height(FirefoxTheme.layout.space.static200))

    RecentlyVisited(
        recentVisits = recentVisits,
        menuItems =
            listOfNotNull(
                RecentVisitMenuItem(
                    title = stringResource(R.string.recently_visited_menu_item_remove),
                    onClick = { visit ->
                        when (visit) {
                            is RecentHistoryGroup -> interactor.onRemoveRecentHistoryGroup(visit.title)
                            is RecentHistoryHighlight -> interactor.onRemoveRecentHistoryHighlight(visit.url)
                        }
                    },
                )
            ),
        onRecentVisitClick = { recentlyVisitedItem, pageNumber ->
            when (recentlyVisitedItem) {
                is RecentHistoryHighlight -> {
                    RecentlyVisitedHomepage.historyHighlightOpened.record(NoExtras())
                    interactor.onRecentHistoryHighlightClicked(recentlyVisitedItem)
                }

                is RecentHistoryGroup -> {
                    RecentlyVisitedHomepage.searchGroupOpened.record(NoExtras())
                    History.recentSearchesTapped.record(History.RecentSearchesTappedExtra(pageNumber.toString()))
                    interactor.onRecentHistoryGroupClicked(recentlyVisitedItem)
                }
            }
        },
    )
}

@Composable
private fun CollectionsSection(
    collectionsState: CollectionsState,
    interactor: CollectionInteractor,
    onCollectionsMigrationCardAction: (CollectionsMigrationCardAction) -> Unit,
) {
    when (collectionsState) {
        is CollectionsState.Content -> {
            CollectionsSectionContent {
                Collections(
                    collections = collectionsState.collections,
                    expandedCollections = collectionsState.expandedCollections,
                    interactor = interactor,
                )
            }
        }

        CollectionsState.MigrationCard -> {
            CollectionsSectionContent {
                CollectionsMigrationPromoCard(
                    source = CollectionsMigrationPromoSource.HOMEPAGE,
                    onClick = { onCollectionsMigrationCardAction(ViewTabGroupsClicked) },
                )
            }
        }

        CollectionsState.Gone -> {} // no-op. Nothing is shown where there are no collections.
    }
}

@Composable
private fun observePopularSites(topSites: List<TopSite>?): List<PopularSite> {
    val merinoManifestProvider = components.core.merinoManifestProvider
    val popularSites by
        produceState(
            initialValue = emptyList(),
            key1 = merinoManifestProvider,
            key2 = topSites,
        ) {
            value =
                withContext(Dispatchers.IO) {
                    merinoManifestProvider
                        .getTopDomains(
                            limit = POPULAR_SITES_TO_SHOW,
                            excludedDomains =
                                topSites.orEmpty().mapNotNullTo(mutableSetOf()) {
                                    it.url.toUri().hostWithoutCommonPrefixes
                                },
                        )
                        .map { it.toPopularSite() }
                }
        }
    return popularSites
}

@Composable
private fun CollectionsSectionContent(content: @Composable ColumnScope.() -> Unit) {
    Column(modifier = Modifier.padding(horizontal = horizontalMargin)) {
        Spacer(Modifier.height(56.dp))

        HomeSectionHeader(headerText = stringResource(R.string.collections_header))

        Spacer(Modifier.height(10.dp))

        content()
    }
}

@Composable
@PreviewLightDark
private fun HomepagePreview() {
    FirefoxTheme {
        Surface {
            Homepage(
                state =
                    HomepageState.Normal(
                        shouldShowPrivacyNoticeBanner = false,
                        nimbusMessage = null,
                        topSiteState =
                            TopSiteState(
                                topSites = FakeHomepagePreview.topSites(),
                                colors = TopSiteColors.colors(),
                            ),
                        recentTabs = FakeHomepagePreview.recentTabs(),
                        recentSyncedTabSectionState =
                            RecentSyncedTabSectionState.Visible(FakeHomepagePreview.recentSyncedTab()),
                        bookmarks = FakeHomepagePreview.bookmarks(),
                        recentlyVisited = FakeHomepagePreview.recentHistory(),
                        collectionsState = CollectionsState.Gone,
                        showPrivacyReport = true,
                        trackersBlockedCount = 754,
                        headerState = HeaderState(showStoriesButton = true),
                        middleSearchState = MiddleSearchState(searchBarVisible = true, searchBarEnabled = false),
                        firstFrameDrawn = true,
                        setupChecklistState = null,
                        isSearchInProgress = false,
                        bottomPadding = 68,
                    ),
                interactor = FakeHomepagePreview.homepageInteractor,
                onCollectionsMigrationCardAction = {},
                onTopSitesItemBound = {},
                middleSearchPinState = rememberMiddleSearchPinState(),
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

@Composable
@PreviewLightDark
private fun HomepageBannerPreview() {
    FirefoxTheme {
        Surface {
            Homepage(
                state =
                    HomepageState.Normal(
                        shouldShowPrivacyNoticeBanner = true,
                        nimbusMessage = null,
                        topSiteState =
                            TopSiteState(
                                topSites = FakeHomepagePreview.topSites(),
                                colors = TopSiteColors.colors(),
                            ),
                        recentTabs = FakeHomepagePreview.recentTabs(),
                        recentSyncedTabSectionState =
                            RecentSyncedTabSectionState.Visible(FakeHomepagePreview.recentSyncedTab()),
                        bookmarks = FakeHomepagePreview.bookmarks(),
                        recentlyVisited = FakeHomepagePreview.recentHistory(),
                        collectionsState = CollectionsState.Gone,
                        showPrivacyReport = true,
                        trackersBlockedCount = 754,
                        headerState = HeaderState(showStoriesButton = true),
                        middleSearchState = MiddleSearchState(searchBarVisible = true, searchBarEnabled = false),
                        firstFrameDrawn = true,
                        setupChecklistState = null,
                        isSearchInProgress = false,
                        bottomPadding = 68,
                    ),
                interactor = FakeHomepagePreview.homepageInteractor,
                onCollectionsMigrationCardAction = {},
                onTopSitesItemBound = {},
                middleSearchPinState = rememberMiddleSearchPinState(),
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

@Composable
@PreviewLightDark
private fun HomepagePreviewCollections() {
    FirefoxTheme {
        Surface {
            Homepage(
                state =
                    HomepageState.Normal(
                        shouldShowPrivacyNoticeBanner = false,
                        nimbusMessage = null,
                        recentlyVisited = FakeHomepagePreview.recentHistory(),
                        collectionsState = FakeHomepagePreview.collectionState(),
                        showPrivacyReport = true,
                        trackersBlockedCount = 754,
                        headerState = HeaderState(showStoriesButton = true),
                        middleSearchState = MiddleSearchState(searchBarVisible = true, searchBarEnabled = false),
                        firstFrameDrawn = true,
                        setupChecklistState = null,
                        isSearchInProgress = false,
                        bottomPadding = 68,
                    ),
                interactor = FakeHomepagePreview.homepageInteractor,
                onCollectionsMigrationCardAction = {},
                onTopSitesItemBound = {},
                middleSearchPinState = rememberMiddleSearchPinState(),
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

@Composable
@PreviewLightDark
private fun HomepageCollectionsMigrationCardPreview() {
    FirefoxTheme {
        Surface {
            Homepage(
                state =
                    HomepageState.Normal(
                        shouldShowPrivacyNoticeBanner = false,
                        nimbusMessage = null,
                        recentlyVisited = FakeHomepagePreview.recentHistory(),
                        collectionsState = CollectionsState.MigrationCard,
                        showPrivacyReport = true,
                        trackersBlockedCount = 754,
                        headerState = HeaderState(showStoriesButton = true),
                        middleSearchState = MiddleSearchState(searchBarVisible = true, searchBarEnabled = false),
                        firstFrameDrawn = true,
                        setupChecklistState = null,
                        isSearchInProgress = false,
                        bottomPadding = 68,
                    ),
                interactor = FakeHomepagePreview.homepageInteractor,
                onCollectionsMigrationCardAction = {},
                onTopSitesItemBound = {},
                middleSearchPinState = rememberMiddleSearchPinState(),
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

@Composable
@PreviewLightDark
private fun MinimalHomepagePreview() {
    FirefoxTheme {
        Surface {
            Homepage(
                state =
                    HomepageState.Normal(
                        shouldShowPrivacyNoticeBanner = false,
                        nimbusMessage = null,
                        topSiteState =
                            TopSiteState(
                                topSites = FakeHomepagePreview.topSites(),
                                colors = TopSiteColors.colors(),
                            ),
                        collectionsState = CollectionsState.Gone,
                        showPrivacyReport = true,
                        trackersBlockedCount = 754,
                        headerState = HeaderState(showStoriesButton = true),
                        firstFrameDrawn = true,
                        setupChecklistState = null,
                        isSearchInProgress = false,
                        bottomPadding = 68,
                    ),
                interactor = FakeHomepagePreview.homepageInteractor,
                onCollectionsMigrationCardAction = {},
                onTopSitesItemBound = {},
                middleSearchPinState = rememberMiddleSearchPinState(),
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

@Composable
@Preview
private fun PrivateHomepagePreview() {
    FirefoxTheme(theme = Theme.Private) {
        Homepage(
            state =
                HomepageState.Private(
                    headerState = HeaderState(showStoriesButton = true),
                    firstFrameDrawn = true,
                    isSearchInProgress = false,
                ),
            interactor = FakeHomepagePreview.homepageInteractor,
            onCollectionsMigrationCardAction = {},
            onTopSitesItemBound = {},
            middleSearchPinState = rememberMiddleSearchPinState(),
            modifier = Modifier.fillMaxSize(),
        )
    }
}

internal val horizontalMargin: Dp
    @Composable @ReadOnlyComposable get() = dimensionResource(R.dimen.home_item_horizontal_margin)

private val verticalMargin: Dp
    @Composable @ReadOnlyComposable get() = dimensionResource(R.dimen.home_item_vertical_margin)
