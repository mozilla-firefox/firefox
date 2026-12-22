/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.menu.DropdownMenu
import mozilla.components.compose.base.menu.MenuItem
import mozilla.components.compose.base.modifier.thenConditional
import mozilla.components.compose.base.text.Text as MenuText
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

internal const val PROTECTION_STATUS_PILL_TEST_TAG = "trackersBlockedCard.protectionStatusPill"

/**
 * A card that displays the number of trackers blocked.
 *
 * @param trackersBlockedCount The number of trackers blocked in the last 30 days to display.
 * @param modifier Modifier to be applied to the card.
 * @param onPrivacyReportTapped Invoked when the card is tapped. If null, tapping the card does nothing.
 * @param onRemove Invoked when the user chooses to remove the card from the menu shown on long press. If null, long
 *   press does nothing. The card is only clickable when this or [onPrivacyReportTapped] is set.
 */
@Composable
fun TrackersBlockedCard(
    trackersBlockedCount: Int,
    modifier: Modifier = Modifier,
    onPrivacyReportTapped: (() -> Unit)? = null,
    onRemove: (() -> Unit)? = null,
) {
    val shape = MaterialTheme.shapes.extraLarge
    var isMenuExpanded by remember { mutableStateOf(false) }

    Box(modifier = modifier) {
        Row(
            modifier =
                Modifier.testTag(PROTECTION_STATUS_PILL_TEST_TAG)
                    .background(
                        color = MaterialTheme.colorScheme.surfaceBright,
                        shape = shape,
                    )
                    .clip(shape)
                    .thenConditional(
                        Modifier.combinedClickable(
                            onClick = { onPrivacyReportTapped?.invoke() },
                            onLongClickLabel = stringResource(R.string.trackers_blocked_menu_item_remove),
                            onLongClick = onRemove?.let { { isMenuExpanded = true } },
                        ),
                        { onPrivacyReportTapped != null || onRemove != null },
                    )
                    .padding(
                        horizontal = FirefoxTheme.layout.space.static200,
                        vertical = FirefoxTheme.layout.space.static100,
                    ),
            horizontalArrangement = Arrangement.spacedBy(FirefoxTheme.layout.space.static100),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                painter = painterResource(iconsR.drawable.mozac_ic_shield_checkmark_20),
                contentDescription = null,
                modifier = Modifier.size(20.dp),
                tint = MaterialTheme.colorScheme.tertiary,
            )

            Text(
                text =
                    if (trackersBlockedCount > 0) {
                        pluralStringResource(
                            R.plurals.trackers_blocked_count_2,
                            trackersBlockedCount,
                            trackersBlockedCount,
                        )
                    } else {
                        stringResource(R.string.trackers_blocked_empty)
                    },
                style = FirefoxTheme.typography.body2,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }

        DropdownMenu(
            menuItems =
                listOf(
                    MenuItem.TextItem(MenuText.Resource(R.string.trackers_blocked_menu_item_remove)) {
                        isMenuExpanded = false
                        onRemove?.invoke()
                    }
                ),
            expanded = isMenuExpanded && onRemove != null,
            onDismissRequest = { isMenuExpanded = false },
        )
    }
}

@PreviewLightDark
@Composable
private fun TrackersBlockedCardPreview() {
    FirefoxTheme {
        Surface {
            TrackersBlockedCard(
                trackersBlockedCount = 754,
                onPrivacyReportTapped = {},
                onRemove = {},
            )
        }
    }
}

@PreviewLightDark
@Composable
private fun TrackersBlockedCardEmptyPreview() {
    FirefoxTheme {
        Surface {
            TrackersBlockedCard(
                trackersBlockedCount = 0,
                onPrivacyReportTapped = {},
                onRemove = {},
            )
        }
    }
}
