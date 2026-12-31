/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import androidx.compose.animation.BoundsTransform
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.VisibilityThreshold
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitTouchSlopOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.State
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerId
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.round
import kotlin.math.min
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.menu.ui.utils.DRAGGED_GROUP_ALPHA

/** Test tag of the copy of the dragged item, which follows the finger. */
internal const val EDIT_GRID_DRAGGED_PILL_TAG = "editMenuGrid.draggedPill"

/** Test tag of the bar showing where the dragged item is dropped. */
internal const val EDIT_GRID_DROP_BAR_TAG = "editMenuGrid.dropBar"

/**
 * State of dragging the items of a menu section shown as a grid. All positions are in pixels, in the content the items
 * are shown in, from its top left corner in any layout direction.
 *
 * @param items The items as last saved.
 * @param isRtl Whether the items are laid out from right to left.
 * @param gap Space between the items of a row, as rounded by the layout.
 */
@Stable
internal class GridDragState(
    items: State<CustomizeMenuItems>,
    isRtl: State<Boolean>,
    gap: State<Int>,
) {
    /** The items as last saved. */
    val items: CustomizeMenuItems by items
    private val isRtl by isRtl
    private val gap by gap

    private var draggedKey by mutableStateOf<String?>(null)
    private var grabFraction = Offset.Zero
    private var pickupSize by mutableStateOf(Size.Zero)

    /** Key of the item dragged last, drawn over the others also once it was let go of, as it glides to its place. */
    var lastDraggedKey by mutableStateOf<String?>(null)
        private set

    /** Top left corner of the copy of the dragged item. Stays where the last one was let go of, to glide from there. */
    var copyOffset by mutableStateOf(Offset.Zero)
        private set

    /** Height the row of the shown items had when the dragged item was picked up. */
    var pickupRowHeight by mutableFloatStateOf(0f)
        private set

    private var contentCoordinates: LayoutCoordinates? = null
    private val pillBounds = mutableStateMapOf<String, Rect>()
    private var visibleRowBounds by mutableStateOf<Rect?>(null)
    private var hiddenTitleBounds by mutableStateOf<Rect?>(null)
    private var hiddenAreaBounds by mutableStateOf<Rect?>(null)

    /** Whether an item is dragged. */
    val isDragging: Boolean
        get() = draggedKey != null

    /** The dragged item, if any. */
    val draggedRow: EditMenuItemsRow.Item? by derivedStateOf {
        draggedKey?.let { key -> (this.items.shownRows + this.items.hiddenRows).firstOrNull { it.key == key } }
            as? EditMenuItemsRow.Item
    }

    private val otherShownKeys: List<String> by derivedStateOf {
        this.items.shownRows.map { it.key }.filter { it != draggedKey }
    }

    private val otherHiddenKeys: List<String> by derivedStateOf {
        this.items.hiddenRows.map { it.key }.filter { it != draggedKey }
    }

    /** Width each shown item has at rest, with the dragged one among them. */
    val shownPillWidth: Float by derivedStateOf {
        val count = otherShownKeys.size
        ((visibleRowBounds?.width ?: 0f) - count * this.gap) / (count + 1)
    }

    /** Size of the copy of the dragged item: as when it was picked up, but no wider than its place among the shown. */
    val copySize: Size by derivedStateOf {
        Size(width = min(pickupSize.width, shownPillWidth), height = pickupSize.height)
    }

    private val copyRect: Rect?
        get() = if (isDragging) Rect(copyOffset, copySize) else null

    /** Whether the dragged item is over the area holding the hidden ones. */
    val isOverHiddenArea: Boolean by derivedStateOf {
        val copyCenter = copyRect?.center
        val hiddenTitle = hiddenTitleBounds
        copyCenter != null && hiddenTitle != null && copyCenter.y > hiddenTitle.bottom
    }

    /**
     * Whether the dragged item is hidden if the user lets go of it: it is a shown one which can be hidden, over the
     * area holding the hidden ones and not below it.
     */
    private val isHiding: Boolean by derivedStateOf {
        val row = draggedRow?.takeUnless { it.isHidden || this.items.cannotBeHidden(it.key) }
        val hiddenAreaEnd = hiddenAreaBounds?.bottom ?: 0f
        val isAboveEnd = copyRect?.let { it.center.y <= hiddenAreaEnd } == true
        row != null && isOverHiddenArea && isAboveEnd
    }

    /** Whether the bar is shown after the hidden items, as the dragged one is dropped there. */
    val showsHiddenBar: Boolean
        get() = isHiding && otherHiddenKeys.isNotEmpty()

    /**
     * Index among the other shown items before which the dragged one is dropped, and the bar is shown, or their number
     * to drop it after them. `null` if it is not dropped among them.
     */
    val shownBarSlot: Int? by derivedStateOf {
        val copyCenter = copyRect?.center?.takeUnless { isOverHiddenArea }
        val row = visibleRowBounds
        val count = otherShownKeys.size
        if (copyCenter == null || row == null || count == 0) return@derivedStateOf null
        // The others as laid out at rest, without the bar's space and wherever their glide is.
        val width = if (draggedRow?.isHidden == false) shownPillWidth else (row.width - (count - 1) * this.gap) / count
        (0 until count).count { index ->
            val fromStart = index * (width + this.gap) + width / 2
            if (this.isRtl) row.right - fromStart > copyCenter.x else row.left + fromStart < copyCenter.x
        }
    }

    /** Where the dragged item is dropped if the user lets go of it, or `null` if nothing changes then. */
    val dropTarget: CustomizeMenuDropTarget? by derivedStateOf {
        val slot = shownBarSlot
        when {
            isHiding ->
                otherHiddenKeys.lastOrNull()?.let { CustomizeMenuDropTarget.NextTo(it, placeAfter = true) }
                    ?: CustomizeMenuDropTarget.EmptyHiddenArea
            slot == null -> null
            slot == 0 -> CustomizeMenuDropTarget.NextTo(otherShownKeys.first(), placeAfter = false)
            else -> CustomizeMenuDropTarget.NextTo(otherShownKeys[slot - 1], placeAfter = true)
        }
    }

    /**
     * Find the item the finger went down on: the one drawn over the others if they overlap. If it is then dragged, this
     * point of it stays under the finger, wherever it glided to in the meantime.
     *
     * @param position Where the finger went down.
     * @return Key of the item, if any.
     */
    fun press(position: Offset): String? {
        val pressed = pillBounds.entries.filter { position in it.value }
        val (key, bounds) = pressed.firstOrNull { it.key == lastDraggedKey } ?: pressed.firstOrNull() ?: return null
        grabFraction =
            Offset(
                x = (position.x - bounds.left) / bounds.width,
                y = (position.y - bounds.top) / bounds.height,
            )
        return key
    }

    /** Pick up the pressed item, with [key], unless one is dragged already. Returns whether it was picked up. */
    fun start(key: String): Boolean {
        val bounds = pillBounds[key]
        if (isDragging || bounds == null) return false
        pickupSize = bounds.size
        pickupRowHeight = visibleRowBounds?.height ?: 0f
        draggedKey = key
        lastDraggedKey = key
        return true
    }

    /** Move the dragged item with the finger, now at [position]. */
    fun moveTo(position: Offset) {
        copyOffset = position - Offset(grabFraction.x * copySize.width, grabFraction.y * copySize.height)
    }

    /** Stop dragging. */
    fun reset() {
        draggedKey = null
    }

    /** Record the [coordinates] of the content the items are shown in. */
    fun placeContent(coordinates: LayoutCoordinates) {
        contentCoordinates = coordinates
    }

    /** Record where the item with [key] is shown. */
    fun placePill(key: String, coordinates: LayoutCoordinates) {
        val bounds = coordinates.boundsInContent() ?: return
        if (pillBounds[key] != bounds) pillBounds[key] = bounds
    }

    /** Forget where the item with [key] was shown. */
    fun removePill(key: String) {
        pillBounds.remove(key)
    }

    /** Record where the row of the shown items is. */
    fun placeVisibleRow(coordinates: LayoutCoordinates) {
        visibleRowBounds = coordinates.boundsInContent()
    }

    /** Record where the title above the hidden items is. */
    fun placeHiddenTitle(coordinates: LayoutCoordinates) {
        hiddenTitleBounds = coordinates.boundsInContent()
    }

    /** Record where the row of the hidden items, or the empty area to drag items into, is. */
    fun placeHiddenArea(coordinates: LayoutCoordinates) {
        hiddenAreaBounds = coordinates.boundsInContent()
    }

    private fun LayoutCoordinates.boundsInContent(): Rect? =
        contentCoordinates?.takeIf { it.isAttached }?.localBoundingBoxOf(this, clipBounds = false)
}

/** Remember the [GridDragState] of dragging [items]. The drag ends if the dragged item is no longer one of them. */
@Composable
internal fun rememberGridDragState(items: CustomizeMenuItems): GridDragState {
    val density = LocalDensity.current
    val currentItems = rememberUpdatedState(items)
    val isRtl = rememberUpdatedState(LocalLayoutDirection.current == LayoutDirection.Rtl)
    val gap = rememberUpdatedState(with(density) { AcornTheme.layout.space.static100.roundToPx() })
    val state = remember { GridDragState(currentItems, isRtl, gap) }
    if (state.isDragging && state.draggedRow == null) SideEffect { state.reset() }
    return state
}

/** Record where the item with [key] is shown, for [state] to know what is dragged and where to. */
@Composable
internal fun Modifier.gridPillBounds(state: GridDragState, key: String): Modifier {
    DisposableEffect(state, key) { onDispose { state.removePill(key) } }
    return onGloballyPositioned { state.placePill(key, it) }
}

/**
 * Drag the item under the finger as soon as the user moves it, in any direction, until that finger is lifted, or call
 * [onLongPress] once the user held it for a long press without moving, after which this touch no longer drags it. Other
 * fingers are ignored.
 *
 * @param state State of dragging the items shown inside this.
 * @param onLongPress Called with the key of the item the user long presses, while the finger is still down.
 * @param onDrop Called with the key of the dragged item and where it is dropped when the user lets go of it, unless
 *   that is nowhere.
 */
@Composable
internal fun Modifier.gridItemsDrag(
    state: GridDragState,
    onLongPress: (key: String) -> Unit,
    onDrop: (key: String, target: CustomizeMenuDropTarget) -> Unit,
): Modifier {
    val currentOnLongPress by rememberUpdatedState(onLongPress)
    val currentOnDrop by rememberUpdatedState(onDrop)
    return pointerInput(state) {
        awaitEachGesture {
            val down = awaitFirstDown()
            val key = state.press(down.position) ?: return@awaitEachGesture
            val slopChange = awaitPickUpOrLongPress(down, key, state, currentOnLongPress) ?: return@awaitEachGesture
            try {
                state.moveTo(slopChange.position)
                if (dragUntilUp(down.id, state)) state.dropTarget?.let { currentOnDrop(key, it) }
            } finally {
                state.reset()
            }
        }
    }
}

/** Wait for the pointer of [down] to move by the touch slop, picking the item with [key] up then if it can be. */
private suspend fun AwaitPointerEventScope.awaitPickUp(
    down: PointerInputChange,
    key: String,
    state: GridDragState,
): PointerInputChange? =
    awaitTouchSlopOrCancellation(down.id) { change, _ ->
        if (change.id == down.id && state.start(key)) change.consume()
    }

/**
 * Wait for the pointer of [down] to move by the touch slop, or call [onLongPress] if it is held still for a long press,
 * in which case this consumes the rest of the touch and returns `null`.
 */
private suspend fun AwaitPointerEventScope.awaitPickUpOrLongPress(
    down: PointerInputChange,
    key: String,
    state: GridDragState,
    onLongPress: (key: String) -> Unit,
): PointerInputChange? {
    var slop: PointerInputChange? = null
    val isBeforeLongPress =
        withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
            slop = awaitPickUp(down, key, state)
            true
        }
    if (isBeforeLongPress != null) return slop
    if (isStill(down) && !state.isDragging) {
        onLongPress(key)
        consumeUntilUp(down.id)
        return null
    }
    return awaitPickUp(down, key, state)
}

/**
 * Move the dragged item of [state] with the pointer with [id] until it is lifted. Returns false if the touch was taken
 * away instead.
 */
private suspend fun AwaitPointerEventScope.dragUntilUp(id: PointerId, state: GridDragState): Boolean {
    while (true) {
        val change = awaitPointerEvent().changes.firstOrNull { it.id == id }
        if (change == null || change.isConsumed) return false
        if (!change.pressed) return true
        state.moveTo(change.position)
        change.consume()
    }
}

/**
 * Show the dragged item under the finger. Has to be drawn over the items.
 *
 * @param state State of dragging the items.
 * @param pill Shows the dragged item with the given layout.
 */
@Composable
internal fun GridDragOverlay(state: GridDragState, pill: @Composable (PillLayout) -> Unit) {
    // Also there while nothing is dragged, as an item let go of glides to its place from where this is.
    Box(
        modifier =
            Modifier.layout { measurable, constraints ->
                val placeable = measurable.measure(constraints)
                layout(placeable.width, placeable.height) {
                    // The item moves with this at once, while the other changes of its place are animated.
                    withMotionFrameOfReferencePlacement { placeable.placeWithLayer(state.copyOffset.round()) }
                }
            }
    ) {
        state.draggedRow?.let { row ->
            pill(
                PillLayout(
                    row = row,
                    outer = Modifier,
                    size = Modifier.size(with(LocalDensity.current) { state.copySize.toDpSize() }),
                    inner =
                        Modifier.alpha(DRAGGED_GROUP_ALPHA).testTag(EDIT_GRID_DRAGGED_PILL_TAG).clearAndSetSemantics {},
                )
            )
        }
    }
}

/**
 * The bar showing where the dragged item is dropped, as tall as the row it is in.
 *
 * @param modifier The [Modifier] to be applied to the bar.
 */
@Composable
internal fun GridDropBar(modifier: Modifier) {
    Box(
        modifier =
            modifier
                .width(AcornTheme.layout.border.heaviest)
                .fillMaxHeight()
                .background(color = MaterialTheme.colorScheme.tertiary, shape = CircleShape)
                .testTag(EDIT_GRID_DROP_BAR_TAG)
    )
}

/**
 * Pills glide to their place with the spring the list editor uses, except the dragged one, which stays under the
 * finger.
 *
 * @param state State of dragging the items.
 * @param key Key of the item of the pill.
 */
internal fun gridPillBoundsTransform(state: GridDragState, key: String) = BoundsTransform { _, _ ->
    if (state.draggedRow?.key == key) {
        snap()
    } else {
        spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = Spring.StiffnessMediumLow,
            visibilityThreshold = Rect.VisibilityThreshold,
        )
    }
}
