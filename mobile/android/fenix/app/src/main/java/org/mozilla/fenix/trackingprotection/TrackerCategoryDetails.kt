/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import androidx.annotation.PluralsRes
import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CornerBasedShape
import androidx.compose.foundation.shape.CornerSize
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.button.IconButton
import mozilla.components.feature.protection.dashboard.TrackerCategory
import mozilla.components.feature.protection.dashboard.TrackersBlockedCategory
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

private data class CategoryDetailsText(
    @param:PluralsRes val headingPluralsRes: Int,
    @param:StringRes val descriptionRes: Int,
    @param:StringRes val emptyStateRes: Int = R.string.protections_dashboard_tracker_category_no_details,
)

private fun TrackerCategory.detailsText(): CategoryDetailsText =
    when (this) {
        TrackerCategory.CROSS_SITE_COOKIES ->
            CategoryDetailsText(
                headingPluralsRes = R.plurals.protections_dashboard_blocked_cross_site_cookies,
                descriptionRes = R.string.etp_cookies_description_2,
            )

        TrackerCategory.SOCIAL_MEDIA_TRACKERS ->
            CategoryDetailsText(
                headingPluralsRes = R.plurals.protections_dashboard_blocked_social_media_trackers,
                descriptionRes = R.string.etp_social_media_trackers_description,
            )

        TrackerCategory.FINGERPRINTERS ->
            CategoryDetailsText(
                headingPluralsRes = R.plurals.protections_dashboard_blocked_fingerprinters,
                descriptionRes = R.string.etp_known_fingerprinters_description,
                emptyStateRes = R.string.protections_dashboard_fingerprinters_no_details,
            )

        TrackerCategory.TRACKING_CONTENT ->
            CategoryDetailsText(
                headingPluralsRes = R.plurals.protections_dashboard_blocked_tracking_content,
                descriptionRes = R.string.etp_tracking_content_description,
            )

        TrackerCategory.CRYPTOMINERS ->
            CategoryDetailsText(
                headingPluralsRes = R.plurals.protections_dashboard_blocked_cryptominers,
                descriptionRes = R.string.etp_cryptominers_description,
            )
    }

@Composable
internal fun TrackerCategoryDetails(
    category: TrackersBlockedCategory,
    hosts: List<String>?,
    onBackButtonClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val detailsText = category.category.detailsText()
    val cornerShape = MaterialTheme.shapes.extraLarge

    Column(modifier = modifier.fillMaxWidth()) {
        TrackerCategoryDetailsHeader(onBackButtonClick = onBackButtonClick)

        LazyColumn(
            modifier = Modifier.weight(1f, fill = false).fillMaxWidth(),
            contentPadding =
                PaddingValues(
                    start = FirefoxTheme.layout.space.dynamic200,
                    end = FirefoxTheme.layout.space.dynamic200,
                    bottom = FirefoxTheme.layout.space.static200,
                ),
        ) {
            item(key = "header") {
                TrackerCategorySummary(count = category.count, detailsText = detailsText)
            }

            if (hosts != null && hosts.isEmpty() && category.count > 0) {
                item(key = "empty") {
                    TrackerCategoryEmptyBlock(emptyStateRes = detailsText.emptyStateRes, cornerShape = cornerShape)
                }
            } else if (!hosts.isNullOrEmpty()) {
                itemsIndexed(items = hosts, key = { _, host -> "host:$host" }) { index, host ->
                    TrackerCategoryHostItem(
                        host = host,
                        isFirst = index == 0,
                        isLast = index == hosts.lastIndex,
                        cornerShape = cornerShape,
                    )
                }
            }
        }
    }
}

@Composable
private fun TrackerCategoryDetailsHeader(onBackButtonClick: () -> Unit) {
    Row(
        modifier =
            Modifier.fillMaxWidth()
                .forwardDragsToBottomSheet()
                .padding(horizontal = FirefoxTheme.layout.space.static200)
                .padding(bottom = FirefoxTheme.layout.space.static100),
        horizontalArrangement = Arrangement.spacedBy(FirefoxTheme.layout.space.static100),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(
            onClick = onBackButtonClick,
            contentDescription = stringResource(R.string.etp_back_button_content_description),
        ) {
            Icon(
                painter = painterResource(iconsR.drawable.mozac_ic_back_24),
                contentDescription = null,
            )
        }

        Text(
            text = stringResource(R.string.protections_dashboard_title),
            modifier = Modifier.semantics { heading() },
            style = FirefoxTheme.typography.body2,
            color = MaterialTheme.colorScheme.onSurface,
        )
    }
}

@Composable
private fun TrackerCategorySummary(count: Int, detailsText: CategoryDetailsText) {
    Column(
        modifier =
            Modifier.fillMaxWidth()
                .padding(
                    horizontal = FirefoxTheme.layout.space.static200,
                    vertical = FirefoxTheme.layout.space.static100,
                ),
        verticalArrangement = Arrangement.spacedBy(FirefoxTheme.layout.space.static50),
    ) {
        Text(
            text = pluralStringResource(detailsText.headingPluralsRes, count, count),
            modifier = Modifier.semantics { heading() },
            style = FirefoxTheme.typography.headline8,
            color = MaterialTheme.colorScheme.tertiary,
        )

        Text(
            text = stringResource(detailsText.descriptionRes),
            style = FirefoxTheme.typography.caption,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun TrackerCategoryEmptyBlock(@StringRes emptyStateRes: Int, cornerShape: CornerBasedShape) {
    Box(
        modifier =
            Modifier.fillMaxWidth()
                .clip(cornerShape)
                .background(MaterialTheme.colorScheme.surfaceBright)
                .padding(FirefoxTheme.layout.space.static200)
    ) {
        Text(
            text =
                stringResource(
                    emptyStateRes,
                    stringResource(R.string.app_name),
                ),
            style = FirefoxTheme.typography.body2,
            color = MaterialTheme.colorScheme.onSurface,
        )
    }
}

@Composable
private fun TrackerCategoryHostItem(
    host: String,
    isFirst: Boolean,
    isLast: Boolean,
    cornerShape: CornerBasedShape,
) {
    val zeroCorner = CornerSize(0.dp)
    val itemShape =
        cornerShape.copy(
            topStart = if (isFirst) cornerShape.topStart else zeroCorner,
            topEnd = if (isFirst) cornerShape.topEnd else zeroCorner,
            bottomStart = if (isLast) cornerShape.bottomStart else zeroCorner,
            bottomEnd = if (isLast) cornerShape.bottomEnd else zeroCorner,
        )
    val topPadding = if (isFirst) Modifier.padding(top = FirefoxTheme.layout.space.static200) else Modifier
    val bottomPadding = if (isLast) Modifier.padding(bottom = FirefoxTheme.layout.space.static200) else Modifier

    Box(
        modifier =
            Modifier.fillMaxWidth()
                .clip(itemShape)
                .background(MaterialTheme.colorScheme.surfaceBright)
                .padding(horizontal = FirefoxTheme.layout.space.static200)
                .then(topPadding)
                .then(bottomPadding)
    ) {
        Text(
            text = host,
            style = FirefoxTheme.typography.body2,
            color = MaterialTheme.colorScheme.onSurface,
        )
    }
}

@PreviewLightDark
@Composable
private fun TrackerCategoryDetailsPreview() {
    FirefoxTheme {
        Surface {
            TrackerCategoryDetails(
                category =
                    TrackersBlockedCategory(
                        icon = iconsR.drawable.mozac_ic_cookies_24,
                        name = R.plurals.trackers_blocked_panel_num_cross_site_cookies,
                        count = 120,
                        category = TrackerCategory.CROSS_SITE_COOKIES,
                    ),
                hosts = listOf("doubleclick.net", "facebook.net", "googlesyndication.com"),
                onBackButtonClick = {},
            )
        }
    }
}

@PreviewLightDark
@Composable
private fun TrackerCategoryDetailsEmptyPreview() {
    FirefoxTheme {
        Surface {
            TrackerCategoryDetails(
                category =
                    TrackersBlockedCategory(
                        icon = iconsR.drawable.mozac_ic_cookies_24,
                        name = R.plurals.trackers_blocked_panel_num_cross_site_cookies,
                        count = 12,
                        category = TrackerCategory.CROSS_SITE_COOKIES,
                    ),
                hosts = emptyList(),
                onBackButtonClick = {},
            )
        }
    }
}
