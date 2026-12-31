/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.topsites.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CollectionInfo
import androidx.compose.ui.semantics.CollectionItemInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.collectionInfo
import androidx.compose.ui.semantics.collectionItemInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.annotation.FlexibleWindowLightDarkPreview
import mozilla.components.compose.base.favicon.Favicon
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.home.topsites.PopularSite
import org.mozilla.fenix.home.topsites.TOP_SITES_FAVICON_CARD_SIZE
import org.mozilla.fenix.home.topsites.TOP_SITES_FAVICON_SIZE
import org.mozilla.fenix.home.topsites.TOP_SITES_ITEM_SIZE
import org.mozilla.fenix.home.topsites.TOP_SITES_PER_ROW
import org.mozilla.fenix.theme.FirefoxTheme

private const val BADGE_SIZE = 16
private const val PREVIEW_SITE_COUNT = 8

@Composable
internal fun PopularSites(
    sites: List<PopularSite>,
    onClick: (PopularSite) -> Unit,
) {
    Surface(
        shape = MaterialTheme.shapes.extraLarge,
        color = MaterialTheme.colorScheme.surfaceBright,
    ) {
        Column(modifier = Modifier.padding(FirefoxTheme.layout.space.static200)) {
            Text(
                text = stringResource(R.string.homepage_shortcuts_popular_sites),
                style = FirefoxTheme.typography.headline8,
                color = MaterialTheme.colorScheme.onSurface,
            )

            Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))

            val rows = sites.chunked(TOP_SITES_PER_ROW)

            Column(
                modifier =
                    Modifier.semantics {
                        collectionInfo = CollectionInfo(rowCount = rows.size, columnCount = TOP_SITES_PER_ROW)
                    },
                verticalArrangement = Arrangement.spacedBy(FirefoxTheme.layout.space.static100),
            ) {
                rows.forEachIndexed { rowIndex, rowSites ->
                    Row(modifier = Modifier.fillMaxWidth()) {
                        rowSites.forEachIndexed { columnIndex, site ->
                            PopularSiteItem(
                                site = site,
                                onClick = { onClick(site) },
                                modifier =
                                    Modifier.weight(1f).semantics {
                                        collectionItemInfo =
                                            CollectionItemInfo(
                                                rowIndex = rowIndex,
                                                rowSpan = 1,
                                                columnIndex = columnIndex,
                                                columnSpan = 1,
                                            )
                                    },
                            )
                        }
                        // Keep columns aligned when the last row isn't full.
                        repeat(TOP_SITES_PER_ROW - rowSites.size) {
                            Spacer(modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PopularSiteItem(
    site: PopularSite,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    role = Role.Button,
                    onClick = onClick,
                )
                .width(TOP_SITES_ITEM_SIZE.dp)
                .semantics {
                    testTagsAsResourceId = true
                    testTag = "add.to.home.page.popular.site.item"
                },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(contentAlignment = Alignment.BottomEnd) {
            FaviconCard(
                url = site.url,
                imageUrl = site.iconUrl,
            )

            AddBadge()
        }

        Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static100))

        Text(
            text = site.title,
            textAlign = TextAlign.Center,
            overflow = TextOverflow.Ellipsis,
            maxLines = 2,
            style = FirefoxTheme.typography.caption.copy(fontWeight = FontWeight.W700),
            modifier =
                Modifier.semantics {
                    testTagsAsResourceId = true
                    testTag = "add.to.home.page.popular.site.item.title"
                },
        )
    }
}

@Composable
private fun FaviconCard(
    url: String,
    imageUrl: String?,
    modifier: Modifier = Modifier,
) {
    Card(
        modifier = modifier.size(TOP_SITES_FAVICON_CARD_SIZE.dp),
        shape = CircleShape,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border =
            BorderStroke(
                width = FirefoxTheme.layout.border.default,
                color = MaterialTheme.colorScheme.outlineVariant,
            ),
    ) {
        Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment = Alignment.Center,
        ) {
            Surface(
                modifier = Modifier.size(TOP_SITES_FAVICON_SIZE.dp),
                color = MaterialTheme.colorScheme.surfaceDim,
                shape = MaterialTheme.shapes.extraSmall,
            ) {
                Favicon(
                    url = url,
                    size = TOP_SITES_FAVICON_SIZE.dp,
                    imageUrl = imageUrl,
                )
            }
        }
    }
}

@Composable
private fun AddBadge() {
    Card(
        modifier = Modifier.size(BADGE_SIZE.dp),
        shape = CircleShape,
        border =
            BorderStroke(
                width = FirefoxTheme.layout.border.heavy,
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
            ),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHighest),
    ) {
        Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                modifier = Modifier.size(FirefoxTheme.layout.size.static150),
                painter = painterResource(iconsR.drawable.mozac_ic_plus_24),
                contentDescription = null,
            )
        }
    }
}

@Composable
@FlexibleWindowLightDarkPreview
private fun PopularSitesPreview() {
    FirefoxTheme {
        Surface {
            PopularSites(
                sites =
                    List(PREVIEW_SITE_COUNT) {
                        PopularSite(title = "Mozilla", url = "https://mozilla.com", iconUrl = null)
                    },
                onClick = {},
            )
        }
    }
}
