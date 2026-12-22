/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.protection.dashboard

import androidx.annotation.DrawableRes
import androidx.annotation.PluralsRes
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.text.NumberFormat
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.feature.protection.dashboard.facts.emitTrackerCategoryTappedFact

/**
 * Composable for the Tracker Protection Dashboard.
 *
 * @param modifier Modifier to be applied to the dashboard.
 * @param appName Application name used in the dashboard header to promote the trackers blocking feature.
 * @param totalTrackersBlocked Total number of trackers blocked in the last 30 days.
 * @param sitesCount Number of sites the trackers were blocked on.
 * @param dataSavedMB Approximate data saved in megabytes, or null if not available.
 * @param trackersBlocked Breakdown of trackers blocked by their category.
 * @param totalTrackersBlockedAllTime All-time total number of trackers blocked, shown below the header title when
 *   greater than 0.
 * @param onTrackerCategoryClick Optional callback invoked when a tracker category row is clicked.
 * @param contentPadding Inner padding for the stats card content. Allows pushing the content down while leaving room
 *   for an overlay (e.g. a bottom sheet handle) above the title.
 */
@Composable
fun TrackerProtectionDashboard(
    modifier: Modifier = Modifier,
    appName: String,
    totalTrackersBlocked: Int,
    sitesCount: Int,
    dataSavedMB: Int? = null,
    trackersBlocked: List<TrackersBlockedCategory> = emptyList(),
    totalTrackersBlockedAllTime: Int = 0,
    onTrackerCategoryClick: ((TrackerCategory) -> Unit)? = null,
    contentPadding: PaddingValues = PaddingValues(),
) {
    val colors = rememberProtectionsDashboardColors()
    Column(modifier = modifier) {
        StatsCard(
            appName = appName,
            totalTrackersBlocked = totalTrackersBlocked,
            totalTrackersBlockedAllTime = totalTrackersBlockedAllTime,
            sitesCount = sitesCount,
            dataSavedMB = dataSavedMB,
            colors = colors,
            contentPadding = contentPadding,
        )
        if (trackersBlocked.isNotEmpty()) {
            TrackerBreakdownSection(
                trackersBlocked = trackersBlocked,
                maxCount = trackersBlocked.maxOfOrNull { it.count } ?: 1,
                colors = colors,
                onTrackerCategoryClick = onTrackerCategoryClick,
            )
        }
    }
}

@Composable
private fun StatsCard(
    appName: String,
    totalTrackersBlocked: Int,
    totalTrackersBlockedAllTime: Int,
    sitesCount: Int,
    dataSavedMB: Int?,
    colors: ProtectionsDashboardColors,
    modifier: Modifier = Modifier,
    contentPadding: PaddingValues = PaddingValues(),
) {
    val gradientBrush =
        Brush.linearGradient(
            colorStops =
                arrayOf(
                    0.4f to colors.gradientStart,
                    1.0f to colors.gradientEnd,
                )
        )

    Box(modifier = modifier.fillMaxWidth().background(gradientBrush)) {
        Column(
            modifier =
                Modifier.fillMaxWidth()
                    .padding(contentPadding)
                    .padding(horizontal = AcornTheme.layout.space.dynamic200)
                    .padding(top = AcornTheme.layout.space.static150)
                    .padding(bottom = AcornTheme.layout.space.static100),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (totalTrackersBlocked == 0) {
                StatsEmptyContent(appName = appName, totalTrackersBlockedAllTime = totalTrackersBlockedAllTime)
            } else {
                StatsContent(
                    totalTrackersBlocked = totalTrackersBlocked,
                    totalTrackersBlockedAllTime = totalTrackersBlockedAllTime,
                    sitesCount = sitesCount,
                    dataSavedMB = dataSavedMB,
                    colors = colors,
                )
            }
        }
    }
}

@Composable
private fun StatsEmptyContent(appName: String, totalTrackersBlockedAllTime: Int) {
    Image(
        painter = painterResource(R.drawable.firefox_pictorgram_shield_check_rgb_2),
        contentDescription = null,
        modifier = Modifier.size(40.dp),
    )

    Spacer(modifier = Modifier.height(AcornTheme.layout.space.static100))

    Text(
        text = stringResource(R.string.mozac_protections_dashboard_empty_title, appName),
        modifier = Modifier.semantics { heading() },
        style = AcornTheme.typography.subtitle1,
        color = MaterialTheme.colorScheme.onSurface,
        textAlign = TextAlign.Center,
    )

    Text(
        text = stringResource(R.string.mozac_protections_dashboard_empty_subtitle),
        style = AcornTheme.typography.subtitle1,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
    )

    TotalTrackersBlockedText(totalTrackersBlockedAllTime)
}

@Composable
private fun StatsContent(
    totalTrackersBlocked: Int,
    totalTrackersBlockedAllTime: Int,
    sitesCount: Int,
    dataSavedMB: Int?,
    colors: ProtectionsDashboardColors,
) {
    Column(
        modifier = Modifier.semantics(mergeDescendants = true) { heading() },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Image(
            painter = painterResource(R.drawable.firefox_pictorgram_shield_check_rgb_2),
            contentDescription = null,
            modifier = Modifier.size(55.dp),
        )

        Spacer(modifier = Modifier.height(AcornTheme.layout.space.static100))

        Text(
            text = rememberFormattedCount(totalTrackersBlocked),
            fontSize = 48.sp,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.onSurface,
            letterSpacing = 0.18.sp,
        )

        Text(
            text = stringResource(R.string.mozac_protections_dashboard_trackers_blocked_last_30_days_title),
            style = AcornTheme.typography.headline7,
            color = MaterialTheme.colorScheme.onSurface,
            textAlign = TextAlign.Center,
        )

        TotalTrackersBlockedText(totalTrackersBlockedAllTime)

        if (sitesCount > 0) {
            Text(
                text =
                    pluralStringResource(
                        // If we are to use these in the future, move out string from static_strings.xml
                        R.plurals.mozac_protections_dashboard_across_sites,
                        sitesCount,
                        sitesCount,
                    ),
                style = AcornTheme.typography.subtitle1,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
        }
    }

    dataSavedMB
        ?.takeIf { it > 0 }
        ?.let { dataSaved ->
            Spacer(modifier = Modifier.height(AcornTheme.layout.space.dynamic100))

            DataSavedChip(
                dataSavedMB = dataSaved,
                colors = colors,
            )
        }
}

/** Shows the all-time total below the header title, or nothing while it is 0. */
@Composable
private fun TotalTrackersBlockedText(totalTrackersBlockedAllTime: Int) {
    if (totalTrackersBlockedAllTime <= 0) return

    Spacer(modifier = Modifier.height(AcornTheme.layout.space.static50))
    Text(
        text =
            pluralStringResource(
                R.plurals.mozac_protections_dashboard_trackers_blocked_in_total,
                totalTrackersBlockedAllTime,
                rememberFormattedCount(totalTrackersBlockedAllTime),
            ),
        style = AcornTheme.typography.subtitle1,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
    )
}

@Composable
private fun rememberFormattedCount(count: Int): String {
    val locale = LocalConfiguration.current.locales[0]
    return remember(count, locale) { NumberFormat.getIntegerInstance(locale).format(count) }
}

@Composable
private fun DataSavedChip(
    dataSavedMB: Int,
    colors: ProtectionsDashboardColors,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier.semantics { heading() },
        shape = MaterialTheme.shapes.small,
        color = colors.chipBackground,
    ) {
        Text(
            text =
                pluralStringResource(
                    // If we are to use these in the future, move out string from static_strings.xml
                    R.plurals.mozac_protections_dashboard_data_saved,
                    dataSavedMB,
                    dataSavedMB,
                ),
            modifier =
                Modifier.padding(
                    horizontal = AcornTheme.layout.space.static100,
                    vertical = AcornTheme.layout.space.static25,
                ),
            style = AcornTheme.typography.subtitle1,
            color = colors.chipText,
        )
    }
}

@Composable
private fun TrackerBreakdownSection(
    trackersBlocked: List<TrackersBlockedCategory>,
    maxCount: Int,
    colors: ProtectionsDashboardColors,
    modifier: Modifier = Modifier,
    onTrackerCategoryClick: ((TrackerCategory) -> Unit)? = null,
) {
    Column(
        modifier =
            modifier
                .padding(vertical = AcornTheme.layout.space.static200)
                .padding(horizontal = AcornTheme.layout.space.dynamic200)
                .clip(MaterialTheme.shapes.extraLarge),
        verticalArrangement = Arrangement.spacedBy(AcornTheme.layout.space.static25),
    ) {
        trackersBlocked.forEach { category ->
            TrackerCategoryRow(
                trackersBlocked = category,
                maxCount = maxCount,
                colors = colors,
                onTrackerCategoryClick = onTrackerCategoryClick,
            )
        }
    }
}

@Composable
private fun TrackerCategoryRow(
    trackersBlocked: TrackersBlockedCategory,
    maxCount: Int,
    colors: ProtectionsDashboardColors,
    modifier: Modifier = Modifier,
    onTrackerCategoryClick: ((TrackerCategory) -> Unit)? = null,
) {
    val isEmpty = trackersBlocked.count == 0
    val contentColor =
        if (isEmpty) {
            MaterialTheme.colorScheme.onSurfaceVariant
        } else {
            MaterialTheme.colorScheme.onSurface
        }

    val interactionModifier =
        if (onTrackerCategoryClick != null) {
            Modifier.clickable(role = Role.Button) {
                emitTrackerCategoryTappedFact(trackersBlocked.category)
                onTrackerCategoryClick(trackersBlocked.category)
            }
        } else {
            Modifier.pointerInput(trackersBlocked.category) {
                detectTapGestures(onTap = { emitTrackerCategoryTappedFact(trackersBlocked.category) })
            }
        }

    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .clip(MaterialTheme.shapes.extraSmall)
                .background(MaterialTheme.colorScheme.surfaceBright)
                .then(interactionModifier)
                .padding(vertical = AcornTheme.layout.space.static100)
                .padding(horizontal = AcornTheme.layout.space.static200)
                .semantics(mergeDescendants = true) {},
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            painter = painterResource(trackersBlocked.icon),
            contentDescription = null,
            modifier = Modifier.size(AcornTheme.layout.space.static300),
            tint = contentColor,
        )

        Spacer(modifier = Modifier.width(AcornTheme.layout.space.static200))

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = pluralStringResource(trackersBlocked.name, trackersBlocked.count, trackersBlocked.count),
                style = AcornTheme.typography.body1,
                color = contentColor,
                textAlign = TextAlign.Start,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )

            if (!isEmpty) {
                Spacer(modifier = Modifier.height(AcornTheme.layout.space.static100))

                val fraction = if (maxCount > 0) trackersBlocked.count.toFloat() / maxCount else 0f
                val trackHeight = AcornTheme.layout.space.static100
                Canvas(modifier = Modifier.fillMaxWidth().height(trackHeight)) {
                    val strokeWidth = trackHeight.toPx()
                    val y = size.height / 2

                    drawRoundRect(
                        color = colors.progressBar,
                        size = Size(size.width * fraction, strokeWidth),
                        topLeft = Offset(0f, y - strokeWidth / 2),
                        cornerRadius = CornerRadius(strokeWidth / 2),
                    )
                }
            }
        }
    }
}

@PreviewLightDark
@Composable
@Suppress("MagicNumber")
private fun EmptyTrackerProtectionDashboardPreview() {
    AcornTheme {
        Column(
            modifier = Modifier.background(MaterialTheme.colorScheme.surface).padding(AcornTheme.layout.space.static200)
        ) {
            StatsCard(
                appName = "Firefox",
                totalTrackersBlocked = 0,
                totalTrackersBlockedAllTime = 0,
                sitesCount = 0,
                dataSavedMB = 0,
                colors = previewDashboardColors(),
            )
            TrackerBreakdownSection(
                trackersBlocked = emptyList(),
                maxCount = 1,
                colors = previewDashboardColors(),
            )
        }
    }
}

@PreviewLightDark
@Composable
@Suppress("MagicNumber")
private fun TrackerProtectionDashboardPreview() {
    val trackersBlocked =
        listOf(
            TrackersBlockedCategory(
                icon = mozilla.components.ui.icons.R.drawable.mozac_ic_cookies_24,
                name = R.plurals.protections_dashboard_category_cookies,
                count = 302,
                category = TrackerCategory.CROSS_SITE_COOKIES,
            ),
            TrackersBlockedCategory(
                icon = mozilla.components.ui.icons.R.drawable.mozac_ic_thumbs_down_24,
                name = R.plurals.protections_dashboard_category_social,
                count = 241,
                category = TrackerCategory.SOCIAL_MEDIA_TRACKERS,
            ),
            TrackersBlockedCategory(
                icon = mozilla.components.ui.icons.R.drawable.mozac_ic_fingerprinter_24,
                name = R.plurals.protections_dashboard_category_fingerprinters,
                count = 1,
                category = TrackerCategory.FINGERPRINTERS,
            ),
            TrackersBlockedCategory(
                icon = mozilla.components.ui.icons.R.drawable.mozac_ic_image_24,
                name = R.plurals.protections_dashboard_category_tracking_content,
                count = 0,
                category = TrackerCategory.TRACKING_CONTENT,
            ),
        )
    AcornTheme {
        Column(
            modifier = Modifier.background(MaterialTheme.colorScheme.surface).padding(AcornTheme.layout.space.static200)
        ) {
            StatsCard(
                appName = "Firefox",
                totalTrackersBlocked = 754,
                totalTrackersBlockedAllTime = 5305,
                sitesCount = 0,
                dataSavedMB = 0,
                colors = previewDashboardColors(),
            )
            TrackerBreakdownSection(
                trackersBlocked = trackersBlocked,
                maxCount = trackersBlocked.maxOfOrNull { it.count } ?: 1,
                colors = previewDashboardColors(),
            )
        }
    }
}

@Suppress("MagicNumber")
@Composable
@ReadOnlyComposable
private fun previewDashboardColors() =
    when (isSystemInDarkTheme()) {
        true ->
            ProtectionsDashboardColors(
                chipBackground = Color(0xFF1C1B22).copy(alpha = 0.4f),
                chipText = Color(0xFFD9BFFF),
                progressBar = Color(0xFF764EDD),
                gradientStart = Color(0xFF180E30).copy(alpha = 0.5f),
                gradientEnd = Color(0xFF711D08).copy(alpha = 0.5f),
            )

        else ->
            ProtectionsDashboardColors(
                chipBackground = Color.White.copy(alpha = 0.4f),
                chipText = Color(0xFF312A64),
                progressBar = Color(0xFF764EDD),
                gradientStart = Color(0xFFE5D6FF).copy(alpha = 0.5f),
                gradientEnd = Color(0xFFFFD4B7).copy(alpha = 0.5f),
            )
    }

/** The kinds of trackers the dashboard breaks down, used as a stable identity for telemetry. */
enum class TrackerCategory {
    CROSS_SITE_COOKIES,
    SOCIAL_MEDIA_TRACKERS,
    FINGERPRINTERS,
    TRACKING_CONTENT,
}

/**
 * Represents a category of trackers with its count.
 *
 * @property icon Drawable resource ID for the category icon.
 * @property name Plural string resource ID for the category name.
 * @property count Number of trackers blocked in this category.
 * @property category Stable identity of the category, used when emitting interaction facts.
 */
data class TrackersBlockedCategory(
    @param:DrawableRes val icon: Int,
    @param:PluralsRes val name: Int,
    val count: Int,
    val category: TrackerCategory,
)
