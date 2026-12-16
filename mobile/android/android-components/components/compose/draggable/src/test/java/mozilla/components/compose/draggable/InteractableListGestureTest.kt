/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.draggable

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.assertIs
import mozilla.components.compose.draggable.RecordingItemInteractionHandler.Call
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val LIST_TAG = "interactable-list"
private const val FLOAT_TOLERANCE = 0.01f

@RunWith(AndroidJUnit4::class)
class InteractableListGestureTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val keys = (0 until 30).map { "item-$it" }

    @Test
    fun `GIVEN a draggable list WHEN an item is held still during a drag and then moved THEN the drag stays active until release`() {
        val handler = RecordingItemInteractionHandler()
        lateinit var listState: LazyListState
        lateinit var state: ListInteractionState
        composeTestRule.setContent {
            listState = rememberLazyListState()
            state =
                createListInteractionState(
                    listState = listState,
                    ignoredItems = emptySet(),
                    liveReorderEnabled = false,
                    itemInteractionHandler = handler,
                    dragAndDropEnabled = false,
                )
            LazyColumn(
                modifier =
                    Modifier.size(200.dp)
                        .testTag(LIST_TAG)
                        .detectListPressAndDrag(
                            listState = listState,
                            interactionState = state,
                            shouldLongPressToDrag = true,
                        ),
                state = listState,
            ) {
                items(items = keys, key = { it }) {
                    Box(Modifier.fillMaxWidth().height(48.dp))
                }
            }
        }

        var slop = 0f
        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput {
            slop = viewConfiguration.touchSlop
            longPressAt(Offset(24.dp.toPx(), 120.dp.toPx()))
            holdStillThenMoveUp(slop)
        }

        composeTestRule.runOnIdle {
            assertIs<InteractionState.List.Active>(state.draggedItem)
            assertEquals(keys[2], state.draggedItem.key)
            assertEquals(-(1.5f * slop + 3f * slop), state.draggedItem.cumulatedOffset, FLOAT_TOLERANCE)
            assertTrue(Call.DragStart(sourceKey = keys[2], preserveSelectMode = false) in handler.calls)
            assertFalse(Call.DragCancel in handler.calls)
            assertEquals(0, listState.firstVisibleItemIndex)
            assertEquals(0, listState.firstVisibleItemScrollOffset)
        }

        composeTestRule.onNodeWithTag(LIST_TAG).performTouchInput { up() }

        composeTestRule.runOnIdle {
            assertEquals(InteractionState.List.None, state.draggedItem)
            assertTrue(Call.DragEnd in handler.calls)
            assertFalse(Call.DragCancel in handler.calls)
        }
    }
}
