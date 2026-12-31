/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import kotlinx.coroutines.flow.filterNotNull

/**
 * Lets the user feel it whenever the line, bar or highlighted area showing where the dragged group or item is dropped
 * appears or moves to another place.
 *
 * @param items The groups or items as last saved.
 * @param draggedKey Returns the key of the dragged one, if any.
 * @param dropTarget Returns where the dragged one is moved to if the user lets go of it, if anywhere.
 */
@Composable
internal fun DropIndicationHaptics(
    items: HideableListItems,
    draggedKey: () -> Any?,
    dropTarget: () -> CustomizeMenuDropTarget?,
) {
    val hapticFeedback = LocalHapticFeedback.current
    val currentDraggedKey by rememberUpdatedState(draggedKey)
    val currentDropTarget by rememberUpdatedState(dropTarget)
    LaunchedEffect(items) {
        // Different drop targets can show the line at the same place, which is felt only once.
        snapshotFlow {
            val key = currentDraggedKey() ?: return@snapshotFlow null
            currentDropTarget()?.let { items.drop(key, it) }
        }
            .filterNotNull()
            .collect { hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress) }
    }
}
