/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabstray.browser.compose.legacy

import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.assertEquals
import kotlin.test.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.tabstray.browser.compose.ListReorderState
import org.mozilla.fenix.tabstray.browser.compose.createListReorderState
import org.mozilla.fenix.tabstray.browser.compose.detectListPressAndDrag

private const val LIST_TAG = "reorderable-list"
private const val FLOAT_TOLERANCE = 0.01f

@RunWith(AndroidJUnit4::class)
class ReorderableListGestureTest {
    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `GIVEN a draggable list WHEN an item is held still during a drag and then moved THEN the drag stays active until release`() {
        lateinit var host: ListHostState
        composeTestRule.setContent {
            host = listHost(orientation = Orientation.Vertical)
        }

        var slop = 0f
        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            slop = viewConfiguration.touchSlop
            longPressAt(Offset(24.dp.toPx(), 168.dp.toPx()))
            holdStillThenMoveUp(slop)
        }

        composeTestRule.runOnIdle {
            assertEquals("item-3", host.reorderState.draggingItemKey)
            assertEquals(-(1.5f * slop + 3f * slop), host.reorderState.computeItemOffset(3), FLOAT_TOLERANCE)
            assertEquals(0, host.listState.firstVisibleItemIndex)
            assertEquals(0, host.listState.firstVisibleItemScrollOffset)
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput { up() }

        composeTestRule.runOnIdle {
            assertNull(host.reorderState.draggingItemKey)
        }
    }

    @Test
    fun `GIVEN a draggable row WHEN an item is held still during a drag and then moved THEN the drag stays active until release`() {
        lateinit var host: ListHostState
        composeTestRule.setContent {
            host = listHost(orientation = Orientation.Horizontal)
        }

        var slop = 0f
        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            slop = viewConfiguration.touchSlop
            longPressAt(Offset(168.dp.toPx(), 24.dp.toPx()))
            holdStillThenMoveLeft(slop)
        }

        composeTestRule.runOnIdle {
            assertEquals("item-3", host.reorderState.draggingItemKey)
            assertEquals(-(1.5f * slop + 3f * slop), host.reorderState.computeItemOffset(3), FLOAT_TOLERANCE)
            assertEquals(0, host.listState.firstVisibleItemIndex)
            assertEquals(0, host.listState.firstVisibleItemScrollOffset)
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput { up() }

        composeTestRule.runOnIdle {
            assertNull(host.reorderState.draggingItemKey)
        }
    }

    @Composable
    private fun listHost(orientation: Orientation): ListHostState {
        val listState = rememberLazyListState()
        val reorderState =
            createListReorderState(
                listState = listState,
                onMove = { _, _ -> },
                ignoredItems = emptyList(),
            )
        val modifier =
            Modifier.size(200.dp)
                .testTag(LIST_TAG)
                .detectListPressAndDrag(
                    listState = listState,
                    reorderState = reorderState,
                    shouldLongPressToDrag = true,
                )
        when (orientation) {
            Orientation.Vertical ->
                LazyColumn(modifier = modifier, state = listState) {
                    items(30, key = { "item-$it" }) {
                        Box(Modifier.fillMaxWidth().height(48.dp))
                    }
                }
            Orientation.Horizontal ->
                LazyRow(modifier = modifier, state = listState) {
                    items(30, key = { "item-$it" }) {
                        Box(Modifier.fillMaxHeight().width(48.dp))
                    }
                }
        }
        return ListHostState(listState = listState, reorderState = reorderState)
    }

    private class ListHostState(
        val listState: LazyListState,
        val reorderState: ListReorderState,
    )
}
