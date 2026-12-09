/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabgroups

import android.graphics.Rect
import androidx.compose.foundation.interaction.DragInteraction
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toAndroidRect
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionOnScreen
import androidx.compose.ui.res.dimensionResource
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.round
import kotlinx.coroutines.flow.filterIsInstance
import org.mozilla.fenix.R
import org.mozilla.fenix.tabgroups.strip.TabGroupsStripContent
import org.mozilla.fenix.tabgroups.strip.redux.TabGroupsStripAction
import org.mozilla.fenix.tabgroups.strip.redux.TabGroupsStripState
import org.mozilla.fenix.tabgroups.strip.redux.TabGroupsStripStore
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * The strip of the active group's tabs, shown while the active tab is in a group.
 *
 * @param store The [TabGroupsStripStore] driving the strip.
 * @param listState The [LazyListState] containing the strip's scroll position.
 * @param modifier The [Modifier] to be applied to the strip.
 * @param showAddButton Whether the add tab button is shown. Hidden when homepage as a new tab (HNT) is disabled.
 * @param containerColor The background color.
 * @param onLayoutCoordinatesChanged Invoked with the strip's [LayoutCoordinates] while it is shown, and with null once
 *   it is hidden.
 */
@Composable
fun TabGroupsStrip(
    store: TabGroupsStripStore,
    listState: LazyListState,
    modifier: Modifier = Modifier,
    showAddButton: Boolean = true,
    containerColor: Color = MaterialTheme.colorScheme.surface,
    onLayoutCoordinatesChanged: (LayoutCoordinates?) -> Unit = {},
) {
    val state by store.stateFlow.collectAsState()
    val visibleStrip = state as? TabGroupsStripState.TabGroupStripVisible ?: return
    val currentOnLayoutCoordinatesChanged by rememberUpdatedState(onLayoutCoordinatesChanged)

    DisposableEffect(Unit) { onDispose { currentOnLayoutCoordinatesChanged(null) } }

    LaunchedEffect(listState) {
        listState.interactionSource.interactions.filterIsInstance<DragInteraction.Start>().collect {
            store.dispatch(TabGroupsStripAction.StripScrolled)
        }
    }

    Surface(
        modifier =
            modifier
                .fillMaxWidth()
                .height(dimensionResource(R.dimen.tab_groups_strip_height))
                .systemGestureExclusion()
                .onGloballyPositioned { currentOnLayoutCoordinatesChanged(it) },
        color = containerColor,
    ) {
        TabGroupsStripContent(
            state = visibleStrip,
            listState = listState,
            showAddButton = showAddButton,
            onTabClick = { store.dispatch(TabGroupsStripAction.TabClicked(it)) },
            onAddTabClick = { store.dispatch(TabGroupsStripAction.AddTabClicked) },
            onExpandGroupClick = { store.dispatch(TabGroupsStripAction.ExpandGroupClicked) },
        )
    }
}

/** Returns the current bounds of these coordinates in screen coordinates, or null if they are detached. */
internal fun LayoutCoordinates.screenBoundsOrNull(): Rect? =
    if (isAttached) IntRect(positionOnScreen().round(), size).toAndroidRect() else null

@PreviewLightDark
@Composable
private fun TabGroupsStripPreview() {
    val store = remember {
        TabGroupsStripStore(
            initialState =
                TabGroupsStripState.TabGroupStripVisible(
                    groupId = "1",
                    groupTitle = "Group",
                    tabs =
                        listOf(
                            TabGroupsStripState.Tab(
                                id = "1",
                                url = "https://mozilla.org",
                                title = "Mozilla",
                                isFocused = true,
                            )
                        ),
                )
        )
    }

    FirefoxTheme {
        TabGroupsStrip(store = store, listState = rememberLazyListState())
    }
}

@PreviewLightDark
@Composable
private fun TabGroupsStripHiddenPreview() {
    val store = remember { TabGroupsStripStore(initialState = TabGroupsStripState.TabGroupStripHidden) }

    FirefoxTheme {
        TabGroupsStrip(store = store, listState = rememberLazyListState())
    }
}
