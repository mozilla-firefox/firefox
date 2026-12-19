/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.recentlyclosed.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import mozilla.components.compose.base.menu.DropdownMenu
import mozilla.components.compose.base.menu.MenuItem
import mozilla.components.compose.base.text.Text as MenuText
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.compose.base.topappbar.TopAppBar
import mozilla.components.compose.base.topappbar.TopAppBarIconButton
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * The top app bar of the Recently closed tabs screen.
 *
 * @param selectedTabCount The number of selected tabs. Multi-select mode is shown when greater than zero.
 * @param onNavigateUp Invoked when the navigate up button is clicked.
 * @param onClose Invoked when the close button is clicked.
 * @param onShare Invoked when the share button is clicked in multi-select mode.
 * @param onOpenInNewTab Invoked when the open in new tab menu item is clicked in multi-select mode.
 * @param onOpenInPrivateTab Invoked when the open in private tab menu item is clicked in multi-select mode.
 * @param onDelete Invoked when the delete menu item is clicked in multi-select mode.
 */
@Composable
internal fun RecentlyClosedTopAppBar(
    selectedTabCount: Int,
    onNavigateUp: () -> Unit,
    onClose: () -> Unit,
    onShare: () -> Unit,
    onOpenInNewTab: () -> Unit,
    onOpenInPrivateTab: () -> Unit,
    onDelete: () -> Unit,
) {
    val isInSelectionMode = selectedTabCount > 0

    TopAppBar(
        title = stringResource(R.string.library_recently_closed_tabs),
        onNavigateUp = onNavigateUp,
        selectionTitle = stringResource(R.string.history_multi_select_title, selectedTabCount),
        isInSelectionMode = isInSelectionMode,
        trailingActions = {
            if (isInSelectionMode) {
                TopAppBarIconButton(
                    iconRes = iconsR.drawable.mozac_ic_share_android_24,
                    contentDescription = stringResource(R.string.browser_menu_share),
                    onClick = onShare,
                )

                MultiSelectMenu(
                    onOpenInNewTab = onOpenInNewTab,
                    onOpenInPrivateTab = onOpenInPrivateTab,
                    onDelete = onDelete,
                )
            } else {
                TopAppBarIconButton(
                    iconRes = iconsR.drawable.mozac_ic_cross_24,
                    contentDescription = stringResource(R.string.content_description_close_button),
                    onClick = onClose,
                )
            }
        },
    )
}

@Composable
private fun MultiSelectMenu(
    onOpenInNewTab: () -> Unit,
    onOpenInPrivateTab: () -> Unit,
    onDelete: () -> Unit,
) {
    Box {
        var showMenu by remember { mutableStateOf(false) }

        TopAppBarIconButton(
            iconRes = iconsR.drawable.mozac_ic_more_vertical_round_24,
            contentDescription = stringResource(R.string.content_description_menu),
            onClick = { showMenu = true },
        )

        DropdownMenu(
            expanded = showMenu,
            menuItems =
                listOf(
                    MenuItem.TextItem(
                        text = MenuText.Resource(R.string.bookmark_menu_open_in_new_tab_button),
                        onClick = onOpenInNewTab,
                    ),
                    MenuItem.TextItem(
                        text = MenuText.Resource(R.string.bookmark_menu_open_in_private_tab_button),
                        onClick = onOpenInPrivateTab,
                    ),
                    MenuItem.TextItem(
                        text = MenuText.Resource(R.string.bookmark_menu_delete_button),
                        level = MenuItem.FixedItem.Level.Critical,
                        onClick = onDelete,
                    ),
                ),
            onDismissRequest = { showMenu = false },
        )
    }
}

private class RecentlyClosedTopAppBarPreviewParameterProvider :
    ThemedValueProvider<Int>(
        baseValues = sequenceOf(0, 2),
        displayNames = listOf("Default", "Tabs selected"),
    )

@Preview
@Composable
private fun RecentlyClosedTopAppBarPreview(
    @PreviewParameter(RecentlyClosedTopAppBarPreviewParameterProvider::class) selectedTabCount: ThemedValue<Int>
) {
    FirefoxTheme(selectedTabCount.theme) {
        RecentlyClosedTopAppBar(
            selectedTabCount = selectedTabCount.value,
            onNavigateUp = {},
            onClose = {},
            onShare = {},
            onOpenInNewTab = {},
            onOpenInPrivateTab = {},
            onDelete = {},
        )
    }
}
