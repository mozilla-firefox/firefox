/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.State
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import kotlin.math.roundToInt

private const val EXPANSION_ANIMATION_DURATION_MS = 300
private const val OVERLAPPING_PARTS = 3f

/**
 * The window of an expandable item's expansion progress (`0f..1f`) during which one of the rows of its group is
 * revealed.
 *
 * @property parentId Id of the expandable item the row belongs to.
 * @property start Progress at which the row starts to appear.
 * @property end Progress at which the row is fully revealed.
 */
internal data class ExpansionPart(val parentId: String, val start: Float, val end: Float)

/**
 * The [ExpansionPart] of every row of an expanded or collapsing group in this list, by row key. The rows of a group are
 * revealed from the first (the divider above its expandable item) to the last (the end of its sub-items) with about
 * [OVERLAPPING_PARTS] of them growing at the same time, and the last one is revealed at the end of the progress.
 */
internal fun List<EditMenuItemsRow>.expansionParts(): Map<String, ExpansionPart> = buildMap {
    for (header in filterIsInstance<EditMenuItemsRow.Item>()) {
        if (!(header.isExpanded || header.isCollapsing)) continue
        val group = this@expansionParts.filter { it.key == header.key || it.parentId == header.key }
        val span = group.size - 1 + OVERLAPPING_PARTS
        group.forEachIndexed { index, row ->
            put(row.key, ExpansionPart(header.key, start = index / span, end = (index + OVERLAPPING_PARTS) / span))
        }
    }
}

/** State of the expansion of the expandable items of the edit menu items screen. */
@Stable
internal class ExpansionAnimations(
    private val progress: Map<String, State<Float>>,
    private val expandedIds: Set<String>,
    private val isSettling: State<Boolean>,
) {
    /** Whether any expandable item is still short of the progress its expanded state asks for. */
    val isMoving: Boolean by derivedStateOf {
        progress.any { (id, value) -> value.value != if (id in expandedIds) 1f else 0f }
    }

    /** Whether any expandable item is animating, or did so a frame ago. */
    val isAnimating: Boolean by derivedStateOf { isMoving || isSettling.value }

    /** Ids of collapsed expandable items with shown sub-items whose collapse animation has not finished yet. */
    val collapsingIds: Set<String> by derivedStateOf {
        progress.filter { (id, value) -> id !in expandedIds && value.value > 0f }.keys
    }

    /**
     * Progress (`0f..1f`) of the expansion of the item with [id] while any item animates, or `null` when none does or
     * the item has no sub-items to animate.
     */
    fun progressOf(id: String): State<Float>? = if (isAnimating) progress[id] else null
}

/**
 * Remembers and drives [ExpansionAnimations] for [animatedIds] based on [expandedIds].
 *
 * @param animatedIds Ids of the expandable items on the screen that have shown sub-items to animate.
 * @param expandedIds Ids of the expandable items that are expanded in the store.
 */
@Composable
internal fun rememberExpansionAnimations(
    animatedIds: Set<String>,
    expandedIds: Set<String>,
): ExpansionAnimations {
    val progress = mutableMapOf<String, State<Float>>()
    for (id in animatedIds) {
        key(id) {
            progress[id] =
                animateFloatAsState(
                    targetValue = if (id in expandedIds) 1f else 0f,
                    animationSpec = tween(EXPANSION_ANIMATION_DURATION_MS, easing = LinearEasing),
                    label = "ExpansionProgress",
                )
        }
    }
    val isSettling = remember { mutableStateOf(false) }
    val animations = remember(animatedIds, expandedIds) { ExpansionAnimations(progress, expandedIds, isSettling) }
    LaunchedEffect(animations) {
        snapshotFlow { animations.isMoving }
            .collect { moving ->
                if (moving) {
                    isSettling.value = true
                } else {
                    withFrameNanos {}
                    isSettling.value = false
                }
            }
    }
    return animations
}

/**
 * Lays out and clips the node at the share of its height that [part] has revealed while its group animates, fading it
 * in by the same amount.
 *
 * @param part Window of the group's expansion the node is revealed in, or `null` to leave the node unchanged.
 * @param expansions Expansion state of the screen, unchanged when no group animates.
 */
internal fun Modifier.revealed(part: ExpansionPart?, expansions: ExpansionAnimations): Modifier {
    if (part == null) return this
    val progress = expansions.progressOf(part.parentId) ?: return this
    val fraction = { ((progress.value - part.start) / (part.end - part.start)).coerceIn(0f, 1f) }
    return graphicsLayer {
        alpha = fraction()
        clip = fraction() < 1f
    }
        .layout { measurable, constraints ->
            val placeable = measurable.measure(constraints)
            layout(placeable.width, (placeable.height * fraction()).roundToInt()) { placeable.place(0, 0) }
        }
}
