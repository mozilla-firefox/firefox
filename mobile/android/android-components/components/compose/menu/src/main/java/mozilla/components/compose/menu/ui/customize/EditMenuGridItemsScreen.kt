/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.Dp
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.menu.R
import mozilla.components.compose.menu.data.CustomizableMenuItem
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.PreviewClicked
import mozilla.components.compose.menu.store.CustomizableMenuItemsState
import mozilla.components.compose.menu.store.CustomizableMenuItemsStore
import mozilla.components.compose.menu.ui.MenuGridItem
import mozilla.components.compose.menu.ui.utils.DISABLED_ALPHA
import mozilla.components.compose.menu.ui.utils.editGridItemsPreviewData
import mozilla.components.lib.state.ext.observeAsComposableState

/**
 * Content composable for the screen customizing the items of a menu section shown as a grid. The items are pills, the
 * shown ones in a row and the hidden ones in another row below.
 *
 * @param store The [CustomizableMenuItemsStore] managing the state and dispatching events for the items customization.
 * @param showTitles Whether to show the titles of the items.
 * @param modifier The [Modifier] to be applied to the layout.
 */
@Composable
fun EditMenuGridItemsContent(
    store: CustomizableMenuItemsStore,
    showTitles: Boolean,
    modifier: Modifier = Modifier,
) {
    val state by store.observeAsComposableState { it }
    val menuItems =
        remember(state.items, state.hiddenItems) {
            CustomizeMenuItems(
                shown = state.items.withoutIconless(),
                hidden = state.hiddenItems.withoutIconless(),
                expandedIds = emptySet(),
            )
        }

    CustomizeMenuCenteredList(modifier = modifier) { leftPadding, rightPadding ->
        if (!menuItems.isEmpty) {
            EditMenuGridItemsList(
                store = store,
                menuItems = menuItems,
                showTitles = showTitles,
                leftPadding = leftPadding,
                rightPadding = rightPadding,
            )
        }
    }
}

@Composable
private fun EditMenuGridItemsList(
    store: CustomizableMenuItemsStore,
    menuItems: CustomizeMenuItems,
    showTitles: Boolean,
    leftPadding: Dp,
    rightPadding: Dp,
) {
    Column(
        modifier =
            Modifier.fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(
                    PaddingValues.Absolute(
                        left = leftPadding,
                        right = rightPadding,
                        bottom = AcornTheme.layout.space.static300,
                    )
                )
    ) {
        CustomizeMenuDragBar(
            text = stringResource(R.string.mozac_menu_customize_drag_items_to_reorder),
            onPreviewClick = { store.dispatch(PreviewClicked) },
        )

        Box(contentAlignment = AbsoluteAlignment.TopLeft) {
            Column(modifier = Modifier.fillMaxWidth()) {
                EditMenuGridRow(rows = menuItems.shownRows.pills(), showTitles = showTitles)

                CustomizeMenuHiddenTitle(stringResource(R.string.mozac_menu_customize_hidden_items))

                val hiddenPills = menuItems.hiddenRows.pills()
                if (hiddenPills.isEmpty()) {
                    CustomizeMenuDropArea(
                        text = stringResource(R.string.mozac_menu_customize_drag_items_to_hide),
                        isDropTarget = false,
                    )
                } else {
                    EditMenuGridRow(rows = hiddenPills, showTitles = showTitles)
                }
            }
        }
    }
}

/**
 * A row of items shown as pills, equally wide and tall.
 *
 * @param rows The items to show.
 * @param showTitles Whether to show the titles of the items.
 * @param modifier The [Modifier] to be applied to the row, inside the space around it.
 */
@Composable
internal fun EditMenuGridRow(
    rows: List<EditMenuItemsRow.Item>,
    showTitles: Boolean,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier =
            Modifier.fillMaxWidth()
                .padding(
                    start = AcornTheme.layout.space.static200,
                    top = AcornTheme.layout.space.static100,
                    end = AcornTheme.layout.space.static200,
                    bottom = AcornTheme.layout.space.static300,
                )
                .then(modifier)
                .height(IntrinsicSize.Min),
        horizontalArrangement = Arrangement.spacedBy(AcornTheme.layout.space.static100),
    ) {
        rows.forEach { row ->
            key(row.key) {
                EditMenuGridPill(row = row, showTitles = showTitles, modifier = Modifier.weight(1f).fillMaxHeight())
            }
        }
    }
}

/**
 * An item shown as a pill.
 *
 * @param row The item to show.
 * @param showTitles Whether to show the title of the item.
 * @param modifier The [Modifier] to be applied to the pill.
 */
@Composable
internal fun EditMenuGridPill(
    row: EditMenuItemsRow.Item,
    showTitles: Boolean,
    modifier: Modifier = Modifier,
) {
    val item = row.item.item ?: return
    val icon = item.icon ?: return

    CustomizedGroupTheme(containerColor = if (row.isHidden) Color.Transparent else null) {
        MenuGridItem(
            title = if (showTitles) item.title.text else null,
            icon = icon,
            onClickEvent = null,
            onInteraction = {},
            modifier = modifier.then(if (row.isHidden) Modifier.hiddenBorder().alpha(DISABLED_ALPHA) else Modifier),
            contentDescription = item.contentDescription ?: if (showTitles) null else item.title.text,
            state = item.state,
            showContainer = true,
            shape = MaterialTheme.shapes.extraLarge,
            singleLineTitle = true,
        )
    }
}

/** These items with the ones without an icon kept in place but not shown, as they cannot be in a grid. */
private fun List<CustomizableMenuItem>.withoutIconless(): List<CustomizableMenuItem> = map {
    if (it.item?.icon == null) it.copy(item = null) else it
}

private fun List<EditMenuItemsRow>.pills(): List<EditMenuItemsRow.Item> = filterIsInstance<EditMenuItemsRow.Item>()

@PreviewLightDark
@Composable
private fun EditMenuGridItemsContentPreview() {
    AcornTheme {
        val store = remember {
            CustomizableMenuItemsStore(CustomizableMenuItemsState(items = editGridItemsPreviewData))
        }
        EditMenuGridItemsContent(store, showTitles = false)
    }
}
