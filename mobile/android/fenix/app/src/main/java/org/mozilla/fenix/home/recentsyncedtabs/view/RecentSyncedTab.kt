/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.recentsyncedtabs.view

import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mozilla.components.compose.base.button.FilledButton
import mozilla.components.compose.base.menu.DropdownMenu
import mozilla.components.compose.base.menu.MenuItem
import mozilla.components.compose.base.text.Text
import mozilla.components.concept.base.images.ImageLoadRequest
import mozilla.components.concept.sync.DeviceType
import mozilla.components.support.ktx.kotlin.trimmed
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.compose.Image
import org.mozilla.fenix.compose.ThumbnailCard
import org.mozilla.fenix.home.recentsyncedtabs.RecentSyncedTab
import org.mozilla.fenix.home.topsites.ui.HomepageCard
import org.mozilla.fenix.home.topsites.ui.homepageCardImageShape
import org.mozilla.fenix.theme.FirefoxTheme
import org.mozilla.fenix.wallpapers.WallpaperTheme

private const val THUMBNAIL_SIZE = 108

/**
 * A recent synced tab card.
 *
 * @param tab The [RecentSyncedTab] to display.
 * @param backgroundColor The background [Color] of the item.
 * @param buttonBackgroundColor The background [Color] of the item's button.
 * @param buttonTextColor The [Color] of the button's text.
 * @param isPerDeviceSyncCopyEnabled Whether the button uses the per-device Sync copy.
 * @param onRecentSyncedTabClick Invoked when the user clicks on the recent synced tab.
 * @param onSeeAllSyncedTabsButtonClick Invoked when user clicks on the "See all" button in the synced tab card.
 * @param onRemoveSyncedTab Invoked when user clicks on the "Remove" dropdown menu option.
 */
@Suppress("LongMethod", "CognitiveComplexMethod")
@Composable
fun RecentSyncedTab(
    tab: RecentSyncedTab?,
    backgroundColor: Color = WallpaperTheme.cardBackgroundColor,
    buttonBackgroundColor: Color = ButtonDefaults.buttonColors().containerColor,
    buttonTextColor: Color = ButtonDefaults.buttonColors().contentColor,
    isPerDeviceSyncCopyEnabled: Boolean = false,
    onRecentSyncedTabClick: (RecentSyncedTab) -> Unit,
    onSeeAllSyncedTabsButtonClick: () -> Unit,
    onRemoveSyncedTab: (RecentSyncedTab) -> Unit,
) {
    var isDropdownExpanded by remember { mutableStateOf(false) }

    fun removeSyncedTab(recentSyncedTab: RecentSyncedTab) {
        isDropdownExpanded = false
        onRemoveSyncedTab(recentSyncedTab)
    }

    HomepageCard(
        modifier =
            Modifier.fillMaxWidth()
                .combinedClickable(
                    onClick = { tab?.let { onRecentSyncedTabClick(tab) } },
                    onLongClick = { isDropdownExpanded = true },
                ),
        backgroundColor = backgroundColor,
        shape = MaterialTheme.shapes.small,
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
        border = null,
    ) {
        Column(modifier = Modifier.padding(FirefoxTheme.layout.space.static200)) {
            Row(modifier = Modifier.height(IntrinsicSize.Min)) {
                if (tab == null) {
                    RecentTabImagePlaceholder()
                } else {
                    val imageModifier = Modifier.size(108.dp, 80.dp).clip(homepageCardImageShape)

                    if (tab.previewImageUrl != null) {
                        Image(
                            url = tab.previewImageUrl,
                            contentScale = ContentScale.Crop,
                            modifier = imageModifier,
                        )
                    } else {
                        ThumbnailCard(
                            url = tab.url,
                            request =
                                ImageLoadRequest(
                                    id = tab.url.hashCode().toString(),
                                    size = LocalDensity.current.run { THUMBNAIL_SIZE.dp.toPx().toInt() },
                                    isPrivate = false,
                                ),
                            modifier = imageModifier,
                        )
                    }
                }

                Spacer(modifier = Modifier.width(FirefoxTheme.layout.space.static200))

                Column(
                    verticalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxHeight(),
                ) {
                    if (tab == null) {
                        RecentTabTitlePlaceholder()
                    } else {
                        Text(
                            text = tab.title.trimmed(),
                            color = MaterialTheme.colorScheme.onSurface,
                            fontSize = 14.sp,
                            overflow = TextOverflow.Ellipsis,
                            maxLines = 2,
                        )
                    }

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (tab == null) {
                            Box(
                                modifier =
                                    Modifier.background(MaterialTheme.colorScheme.surfaceContainerHighest).size(18.dp)
                            )
                        } else {
                            Icon(
                                painter = painterResource(iconsR.drawable.mozac_ic_sync_tabs_24),
                                contentDescription =
                                    stringResource(R.string.recent_tabs_synced_device_icon_content_description),
                                modifier = Modifier.size(18.dp),
                            )
                        }

                        Spacer(modifier = Modifier.width(FirefoxTheme.layout.space.static100))

                        if (tab == null) {
                            TextLinePlaceHolder()
                        } else {
                            Text(
                                text = tab.deviceDisplayName,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 12.sp,
                                overflow = TextOverflow.Ellipsis,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static400))

            FilledButton(
                text =
                    if (tab != null) {
                        stringResource(
                            if (isPerDeviceSyncCopyEnabled) {
                                R.string.recent_tabs_view_open_tabs_from_other_devices
                            } else {
                                R.string.recent_tabs_see_all_synced_tabs_button_text
                            }
                        )
                    } else {
                        ""
                    },
                modifier = Modifier.fillMaxWidth(),
                contentColor = buttonTextColor,
                containerColor = buttonBackgroundColor,
                onClick = onSeeAllSyncedTabsButtonClick,
            )
        }
    }

    DropdownMenu(
        menuItems =
            listOf(
                MenuItem.TextItem(Text.Resource(R.string.recent_synced_tab_menu_item_remove)) {
                    tab?.let { removeSyncedTab(it) }
                }
            ),
        expanded = isDropdownExpanded && tab != null,
        onDismissRequest = { isDropdownExpanded = false },
    )
}

/** A placeholder for a recent tab image. */
@Composable
private fun RecentTabImagePlaceholder() {
    Box(
        modifier =
            Modifier.size(108.dp, 80.dp)
                .clip(homepageCardImageShape)
                .background(color = MaterialTheme.colorScheme.surfaceContainerHighest)
    )
}

/** A placeholder for a tab title. */
@Composable
private fun RecentTabTitlePlaceholder() {
    Column {
        TextLinePlaceHolder()

        Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static100))

        TextLinePlaceHolder()
    }
}

/** A placeholder for a single line of text. */
@Composable
private fun TextLinePlaceHolder() {
    Box(
        modifier =
            Modifier.height(FirefoxTheme.layout.size.static150)
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.surfaceContainerHighest)
    )
}

@PreviewLightDark
@Composable
private fun LoadedRecentSyncedTab() {
    val tab =
        RecentSyncedTab(
            deviceDisplayName = "Firefox on MacBook",
            deviceType = DeviceType.DESKTOP,
            title = "This is a long site title",
            url = "https://mozilla.org",
            previewImageUrl = "https://mozilla.org",
        )
    FirefoxTheme {
        RecentSyncedTab(
            tab = tab,
            onRecentSyncedTabClick = {},
            onSeeAllSyncedTabsButtonClick = {},
            onRemoveSyncedTab = {},
        )
    }
}

@PreviewLightDark
@Composable
private fun LoadingRecentSyncedTab() {
    FirefoxTheme {
        RecentSyncedTab(
            tab = null,
            buttonBackgroundColor = MaterialTheme.colorScheme.surfaceContainerHighest,
            onRecentSyncedTabClick = {},
            onSeeAllSyncedTabsButtonClick = {},
            onRemoveSyncedTab = {},
        )
    }
}
