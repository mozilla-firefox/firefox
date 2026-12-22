/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.FastOutLinearInEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CornerSize
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.BottomSheetHandle
import mozilla.components.compose.base.modifier.thenConditional
import mozilla.components.compose.base.theme.PreviewThemeProvider
import mozilla.components.compose.base.theme.Theme
import mozilla.components.feature.protection.dashboard.TrackerCategory
import mozilla.components.feature.protection.dashboard.TrackerProtectionDashboard
import mozilla.components.feature.protection.dashboard.TrackersBlockedCategory
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.components.appstate.blockedtrackers.TrackerCategoryHosts
import org.mozilla.fenix.components.appstate.blockedtrackers.totalCount
import org.mozilla.fenix.components.menu.compose.MenuGroup
import org.mozilla.fenix.components.menu.compose.MenuItem
import org.mozilla.fenix.theme.FirefoxTheme
import org.mozilla.fenix.utils.DELAY_MS_MAIN_MENU
import org.mozilla.fenix.utils.DELAY_MS_SUB_MENU
import org.mozilla.fenix.utils.DURATION_MS_MAIN_MENU
import org.mozilla.fenix.utils.DURATION_MS_SUB_MENU
import org.mozilla.fenix.utils.contentGrowth
import org.mozilla.fenix.utils.enterMenu
import org.mozilla.fenix.utils.enterSubmenu
import org.mozilla.fenix.utils.exitMenu
import org.mozilla.fenix.utils.exitSubmenu

/**
 * The trackers protections dashboard styled as a bottom sheet layout.
 *
 * @param totalTrackersBlockedAllTime The all-time total number of trackers blocked across visited websites.
 * @param trackersBlockedLast30Days List of the trackers blocked in the last 30 days, or `null` while loading.
 * @param trackerCategoryHosts Blocked tracker domains loaded for the selected category, or `null` while loading or when
 *   no category is selected.
 * @param onShowTrackerCategoryDetails Invoked when a category's details view is shown.
 * @param onHideTrackerCategoryDetails Invoked when a category's details view is hidden or disposed.
 * @param onClearCookiesAndSiteDataClick Invoked when the "Clear cookies and site data" row is clicked.
 * @param onDismiss Callback for when the user dismisses this panel (by pressing system back or from interacting with
 *   the bottom sheet handle).
 */
@Composable
fun ProtectionsDashboardContent(
    totalTrackersBlockedAllTime: Int,
    trackersBlockedLast30Days: List<TrackersBlockedCategory>?,
    trackerCategoryHosts: TrackerCategoryHosts?,
    onShowTrackerCategoryDetails: (TrackerCategory) -> Unit,
    onHideTrackerCategoryDetails: () -> Unit,
    onClearCookiesAndSiteDataClick: () -> Unit,
    onDismiss: () -> Unit,
) {
    var selectedCategory by rememberSaveable { mutableStateOf<TrackerCategory?>(null) }
    val categories = trackersBlockedLast30Days.orEmpty()
    val selected = categories.firstOrNull { it.category == selectedCategory }

    LaunchedEffect(trackersBlockedLast30Days) {
        if (trackersBlockedLast30Days != null && selected == null) {
            selectedCategory = null
        }
    }

    val shownCategory = selected?.category
    DisposableEffect(shownCategory) {
        val category = shownCategory
        category?.let(onShowTrackerCategoryDetails)
        onDispose {
            if (category != null) {
                onHideTrackerCategoryDetails()
            }
        }
    }

    BackHandler {
        if (selected != null) {
            selectedCategory = null
        } else {
            onDismiss()
        }
    }

    FirefoxTheme {
        val sheetShape =
            MaterialTheme.shapes.extraLarge.copy(
                bottomStart = CornerSize(0.dp),
                bottomEnd = CornerSize(0.dp),
            )

        // Switch only once the category's domains are loaded so that the sheet resizes once, before the details
        // animate in, like the Trust Panel's trackers panel.
        val shownDetails = selected?.takeIf { it.category == trackerCategoryHosts?.category }
        AnimatedContent(
            targetState = shownDetails,
            transitionSpec = { dashboardTransitionSpec() },
            contentKey = { it?.category },
            label = "ProtectionsDashboardAnimation",
        ) { details ->
            if (details == null) {
                ProtectionsDashboardSheet(
                    totalTrackersBlockedAllTime = totalTrackersBlockedAllTime,
                    trackersBlockedLast30Days = categories,
                    sheetShape = sheetShape,
                    onTrackerCategoryClick = { selectedCategory = it },
                    onClearCookiesAndSiteDataClick = onClearCookiesAndSiteDataClick,
                    onDismiss = onDismiss,
                )
            } else {
                // Keep showing the last loaded domains while the details animate out after they were cleared.
                var lastLoadedHosts by remember { mutableStateOf<List<String>?>(null) }
                val loadedHosts = trackerCategoryHosts?.takeIf { it.category == details.category }?.hosts
                SideEffect { loadedHosts?.let { lastLoadedHosts = it } }

                TrackerCategoryDetailsSheet(
                    category = details,
                    hosts = loadedHosts ?: lastLoadedHosts,
                    sheetShape = sheetShape,
                    onBackButtonClick = { selectedCategory = null },
                    onDismiss = onDismiss,
                )
            }
        }
    }
}

private fun AnimatedContentTransitionScope<TrackersBlockedCategory?>.dashboardTransitionSpec(): ContentTransform =
    if (targetState == null) {
        enterMenu(
                duration = DURATION_MS_MAIN_MENU,
                delay = DELAY_MS_MAIN_MENU,
                easing = LinearOutSlowInEasing,
            )
            .togetherWith(
                exitSubmenu(
                    duration = DURATION_MS_MAIN_MENU,
                    easing = FastOutLinearInEasing,
                )
            ) using
            SizeTransform { initialSize, targetSize ->
                contentGrowth(initialSize, targetSize, DURATION_MS_MAIN_MENU)
            }
    } else {
        enterSubmenu(
                duration = DURATION_MS_SUB_MENU,
                delay = DELAY_MS_SUB_MENU,
                easing = LinearOutSlowInEasing,
            )
            .togetherWith(
                exitMenu(
                    duration = DURATION_MS_SUB_MENU,
                    easing = FastOutLinearInEasing,
                )
            ) using
            SizeTransform { initialSize, targetSize ->
                contentGrowth(initialSize, targetSize, DURATION_MS_SUB_MENU)
            }
    }

@Composable
private fun ProtectionsDashboardSheet(
    totalTrackersBlockedAllTime: Int,
    trackersBlockedLast30Days: List<TrackersBlockedCategory>,
    sheetShape: Shape,
    onTrackerCategoryClick: (TrackerCategory) -> Unit,
    onClearCookiesAndSiteDataClick: () -> Unit,
    onDismiss: () -> Unit,
) {
    Box(
        modifier =
            Modifier.fillMaxWidth().clip(sheetShape).forwardDragsToBottomSheet().semantics {
                isTraversalGroup = true
            }
    ) {
        Column(modifier = Modifier.fillMaxWidth().semantics { traversalIndex = 0f }) {
            TrackerProtectionDashboard(
                modifier = Modifier.fillMaxWidth(),
                totalTrackersBlockedAllTime = totalTrackersBlockedAllTime,
                totalTrackersBlocked = trackersBlockedLast30Days.totalCount(),
                sitesCount = 0, // We don't yet have an API to get this data from.
                dataSavedMB = null, // We don't yet have an API to get this data from.
                trackersBlocked = trackersBlockedLast30Days,
                onTrackerCategoryClick = onTrackerCategoryClick,
                contentPadding =
                    PaddingValues(
                        top = FirefoxTheme.layout.size.static300 // handle height + its top padding
                    ),
            )

            ClearCookiesAndSiteDataItem(
                hasCategories = trackersBlockedLast30Days.isNotEmpty(),
                onClick = onClearCookiesAndSiteDataClick,
            )
        }

        BottomSheetHandle(
            onRequestDismiss = onDismiss,
            contentDescription =
                stringResource(R.string.tracker_protections_dashboard_close_handlebar_content_description),
            modifier =
                Modifier.align(Alignment.TopCenter).minimumInteractiveComponentSize().semantics {
                    traversalIndex = 1f
                },
        )
    }
}

@Composable
private fun ClearCookiesAndSiteDataItem(
    hasCategories: Boolean,
    onClick: () -> Unit,
) {
    Box(
        modifier =
            Modifier.thenConditional(
                    modifier = Modifier.padding(top = FirefoxTheme.layout.space.static200),
                    predicate = { !hasCategories },
                )
                .padding(
                    start = FirefoxTheme.layout.space.dynamic200,
                    end = FirefoxTheme.layout.space.dynamic200,
                    bottom = FirefoxTheme.layout.space.static200,
                )
    ) {
        MenuGroup {
            MenuItem(
                label = stringResource(R.string.tracker_protections_dashboard_clear_cookies_and_site_data),
                beforeIconPainter = painterResource(iconsR.drawable.mozac_ic_delete_24),
                afterIconPainter = painterResource(iconsR.drawable.mozac_ic_chevron_right_24),
                onClick = onClick,
            )
        }
    }
}

@Composable
private fun TrackerCategoryDetailsSheet(
    category: TrackersBlockedCategory,
    hosts: List<String>?,
    sheetShape: Shape,
    onBackButtonClick: () -> Unit,
    onDismiss: () -> Unit,
) {
    Column(
        modifier =
            Modifier.fillMaxWidth().clip(sheetShape).background(MaterialTheme.colorScheme.surface).semantics {
                isTraversalGroup = true
            }
    ) {
        Box(
            modifier = Modifier.fillMaxWidth().forwardDragsToBottomSheet().semantics { traversalIndex = 1f },
            contentAlignment = Alignment.Center,
        ) {
            BottomSheetHandle(
                onRequestDismiss = onDismiss,
                contentDescription =
                    stringResource(R.string.tracker_protections_dashboard_close_handlebar_content_description),
                modifier = Modifier.minimumInteractiveComponentSize(),
            )
        }

        TrackerCategoryDetails(
            category = category,
            hosts = hosts,
            onBackButtonClick = onBackButtonClick,
        )
    }
}

/**
 * Forwards drags to the hosting `BottomSheetBehavior` via Compose nested-scroll interop, since
 * `rememberNestedScrollInteropConnection` stops the sheet from intercepting drags directly.
 */
internal fun Modifier.forwardDragsToBottomSheet(): Modifier = composed { verticalScroll(rememberScrollState()) }

@Preview
@Composable
private fun ProtectionsDashboardContentPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    val trackersBlocked =
        listOf(
            TrackersBlockedCategory(
                icon = iconsR.drawable.mozac_ic_image_24,
                name = R.plurals.trackers_blocked_panel_num_trackers_2,
                count = 2234,
                category = TrackerCategory.TRACKING_CONTENT,
            ),
            TrackersBlockedCategory(
                icon = iconsR.drawable.mozac_ic_cookies_24,
                name = R.plurals.trackers_blocked_panel_num_cross_site_cookies,
                count = 302,
                category = TrackerCategory.CROSS_SITE_COOKIES,
            ),
            TrackersBlockedCategory(
                icon = iconsR.drawable.mozac_ic_thumbs_down_24,
                name = R.plurals.trackers_blocked_panel_num_social_media_trackers,
                count = 241,
                category = TrackerCategory.SOCIAL_MEDIA_TRACKERS,
            ),
        )

    FirefoxTheme(theme) {
        Surface {
            ProtectionsDashboardContent(
                totalTrackersBlockedAllTime = 12345,
                trackersBlockedLast30Days = trackersBlocked,
                trackerCategoryHosts = null,
                onShowTrackerCategoryDetails = {},
                onHideTrackerCategoryDetails = {},
                onClearCookiesAndSiteDataClick = {},
                onDismiss = {},
            )
        }
    }
}
