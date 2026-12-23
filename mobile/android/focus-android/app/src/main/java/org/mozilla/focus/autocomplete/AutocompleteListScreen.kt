/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.autocomplete

import android.content.res.Configuration
import androidx.compose.foundation.Image
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import kotlin.math.abs
import kotlin.math.sign
import kotlinx.coroutines.flow.collectLatest
import mozilla.components.compose.base.button.IconButton
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.settings.MENU_ITEM_DISABLED_ALPHA
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusColors
import org.mozilla.focus.ui.theme.focusDimensions

private const val DRAGGED_ROW_Z_INDEX = 1f
private val RowMinHeight = 48.dp
private val MaxAutoScrollStep = 16.dp
private val HandleSize = 48.dp

// Keeps the handle and remove icons 16dp from the edges of the row, inside their 48dp touch targets.
private val RowEdgePadding = 4.dp

/**
 * A custom autocomplete URL.
 *
 * @property domain The URL as saved.
 * @property label The URL as shown, without scheme or "www.".
 */
@Immutable data class CustomDomainItem(val domain: String, val label: String)

/**
 * State of the custom autocomplete URLs screen.
 *
 * @property domains The URLs, in their autocomplete order.
 */
@Immutable data class AutocompleteListUiState(val domains: List<CustomDomainItem>)

/** Test tags of the custom autocomplete URLs screen. */
object AutocompleteListTestTags {
    const val LIST = "autocomplete_list"
    const val ROW = "autocomplete_list_row"
    const val HANDLE = "autocomplete_list_handle"
    const val REMOVE = "autocomplete_list_remove"
    const val ADD = "autocomplete_list_add"
}

/** The saved URLs as [CustomDomainItem]s, in the same order. */
internal fun List<String>.toCustomDomainItems(): List<CustomDomainItem> = map { domain ->
    CustomDomainItem(domain = domain, label = AutocompleteDomainFormatter.format(domain))
}

/**
 * Screen listing the custom autocomplete URLs, each with a handle to reorder it and a button removing it, followed by
 * an action adding a URL.
 *
 * @param state The [AutocompleteListUiState] to display.
 * @param onRemoveClick Invoked with the URL whose remove button is clicked.
 * @param onMove Invoked with the current and new index of a URL each time a drag moves it one position.
 * @param onMoveUp Invoked with the URL whose "Move up" accessibility action is used.
 * @param onMoveDown Invoked with the URL whose "Move down" accessibility action is used.
 * @param onAddClick Invoked when the "Add custom URL" action is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun AutocompleteListScreen(
    state: AutocompleteListUiState,
    onRemoveClick: (CustomDomainItem) -> Unit,
    onMove: (from: Int, to: Int) -> Unit,
    onMoveUp: (CustomDomainItem) -> Unit,
    onMoveDown: (CustomDomainItem) -> Unit,
    onAddClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val dragState = remember { DragState() }
    val scrollState = rememberScrollState()
    val currentDomains by rememberUpdatedState(state.domains.map { it.domain })
    val currentOnMove by rememberUpdatedState(onMove)
    val moveUpLabel = stringResource(R.string.preference_autocomplete_move_up)
    val moveDownLabel = stringResource(R.string.preference_autocomplete_move_down)
    val draggedRowColor = colorResource(R.color.disabled)
    val announceMove = rememberMoveAnnouncer(state.domains)

    AutoScrollWhileDragging(dragState = dragState, scrollState = scrollState, onMove = onMove)

    Column(
        modifier =
            modifier.fillMaxSize().verticalScroll(scrollState).testTag(AutocompleteListTestTags.LIST).semantics {
                testTagsAsResourceId = true
            }
    ) {
        state.domains.forEachIndexed { index, item ->
            key(item.domain) {
                DomainRow(
                    item = item,
                    onRemoveClick = { onRemoveClick(item) },
                    // A removal during a drag would change the order the drag reports its moves from.
                    removeEnabled = dragState.draggedDomain == null,
                    handleGestures = {
                        detectDragGesturesAfterLongPress(
                            onDragStart = { dragState.start(item.domain, currentDomains) },
                            onDragEnd = dragState::stop,
                            onDragCancel = dragState::stop,
                            onDrag = { change, dragAmount ->
                                change.consume()
                                dragState.drag(dragAmount.y, currentOnMove)
                            },
                        )
                    },
                    modifier =
                        Modifier.onSizeChanged { dragState.rowHeights[item.domain] = it.height }
                            .onPlaced { dragState.rowTops[item.domain] = it.positionInParent().y }
                            .reorderActions(
                                moveUp =
                                    (moveUpLabel to
                                            {
                                                announceMove(item.domain)
                                                onMoveUp(item)
                                            })
                                        .takeIf { index > 0 },
                                moveDown =
                                    (moveDownLabel to
                                            {
                                                announceMove(item.domain)
                                                onMoveDown(item)
                                            })
                                        .takeIf { index < state.domains.lastIndex },
                            )
                            .dragged(dragState.draggedDomain == item.domain, { dragState.offset }, draggedRowColor),
                )
            }
        }
        AddDomainRow(onClick = onAddClick)
    }
}

@Composable
private fun DomainRow(
    item: CustomDomainItem,
    onRemoveClick: () -> Unit,
    removeEnabled: Boolean,
    handleGestures: suspend PointerInputScope.() -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = RowMinHeight)
                .padding(horizontal = RowEdgePadding)
                .testTag(AutocompleteListTestTags.ROW),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier =
                Modifier.size(HandleSize)
                    .pointerInput(item.domain) { handleGestures() }
                    .testTag(AutocompleteListTestTags.HANDLE),
            contentAlignment = Alignment.Center,
        ) {
            Image(painter = painterResource(R.drawable.ic_reorder), contentDescription = null)
        }
        Text(
            text = item.label,
            color = colorResource(R.color.primaryText),
            style = MaterialTheme.typography.bodyLarge,
            maxLines = 1,
            overflow = TextOverflow.MiddleEllipsis,
            modifier = Modifier.weight(1f).padding(start = RowEdgePadding),
        )
        IconButton(
            onClick = onRemoveClick,
            contentDescription =
                stringResource(R.string.preference_autocomplete_remove_content_description, item.label),
            modifier = Modifier.testTag(AutocompleteListTestTags.REMOVE),
            colors =
                IconButtonDefaults.iconButtonColors(
                    contentColor = focusColors.toolbarColor,
                    disabledContentColor = focusColors.toolbarColor.copy(alpha = MENU_ITEM_DISABLED_ALPHA),
                ),
            enabled = removeEnabled,
        ) {
            Icon(painter = painterResource(iconsR.drawable.mozac_ic_cross_24), contentDescription = null)
        }
    }
}

@Composable
private fun AddDomainRow(onClick: () -> Unit) {
    Text(
        text = stringResource(R.string.preference_autocomplete_action_add),
        color = colorResource(R.color.primaryText),
        style = MaterialTheme.typography.bodyLarge,
        modifier =
            Modifier.fillMaxWidth()
                .clickable(onClick = onClick)
                .heightIn(min = RowMinHeight)
                .padding(horizontal = focusDimensions.paddingDefault)
                .wrapContentHeight(Alignment.CenterVertically)
                .testTag(AutocompleteListTestTags.ADD),
    )
}

/**
 * While a row is dragged past the top or bottom edge of the list, scrolls the list towards it, faster the further it is
 * past the edge, keeping the row under the finger and moving it past the rows scrolled into view.
 */
@Composable
private fun AutoScrollWhileDragging(
    dragState: DragState,
    scrollState: ScrollState,
    onMove: (from: Int, to: Int) -> Unit,
) {
    val maxStep = with(LocalDensity.current) { MaxAutoScrollStep.toPx() }
    val currentOnMove by rememberUpdatedState(onMove)

    LaunchedEffect(dragState.draggedDomain) {
        if (dragState.draggedDomain == null) return@LaunchedEffect
        // Frames are only requested while the list can scroll towards the row, so the UI goes idle otherwise.
        snapshotFlow { dragState.autoScrollStep(scrollState.value, scrollState.viewportSize, maxStep) }
            .collectLatest { firstStep ->
                var step = firstStep
                while (step != 0f) {
                    withFrameNanos {}
                    val scrolled = scrollState.scrollBy(step)
                    if (scrolled == 0f) break
                    dragState.drag(scrolled, currentOnMove)
                    step = dragState.autoScrollStep(scrollState.value, scrollState.viewportSize, maxStep)
                }
            }
    }
}

/**
 * Returns a function to call with a URL moved by an accessibility action. Once the list is shown with the move, the new
 * position of the URL is announced, as accessibility focus stays on its row and nothing else tells where it went.
 */
@Composable
private fun rememberMoveAnnouncer(domains: List<CustomDomainItem>): (String) -> Unit {
    val view = LocalView.current
    var movedDomain by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(movedDomain, domains) {
        val domain = movedDomain ?: return@LaunchedEffect
        val index = domains.indexOfFirst { it.domain == domain }
        if (index >= 0) {
            @Suppress("DEPRECATION")
            view.announceForAccessibility(
                view.context.getString(R.string.preference_autocomplete_moved_to_position, index + 1, domains.size)
            )
        }
        movedDomain = null
    }

    return remember { { domain -> movedDomain = domain } }
}

// The handle is hidden from accessibility services, so the row offers its moves, labelled, as actions instead.
private fun Modifier.reorderActions(moveUp: Pair<String, () -> Unit>?, moveDown: Pair<String, () -> Unit>?) =
    semantics(mergeDescendants = true) {
        val actions =
            listOfNotNull(moveUp, moveDown).map { (label, move) ->
                CustomAccessibilityAction(label) {
                    move()
                    true
                }
            }
        if (actions.isNotEmpty()) customActions = actions
    }

private fun Modifier.dragged(isDragged: Boolean, offset: () -> Float, color: Color): Modifier =
    if (isDragged) {
        zIndex(DRAGGED_ROW_Z_INDEX).graphicsLayer { translationY = offset() }.background(color)
    } else {
        this
    }

/** The row being dragged, and how far it is from its position in the list. */
@Stable
private class DragState {
    var draggedDomain by mutableStateOf<String?>(null)
        private set

    var offset by mutableFloatStateOf(0f)
        private set

    val rowHeights = mutableMapOf<String, Int>()

    val rowTops = mutableMapOf<String, Float>()

    // The order shown, updated as soon as a move is reported, before the new state is composed.
    private var order: List<String> = emptyList()

    // Where the dragged row is laid out in the list, updated with each reported move like [order].
    private var layoutTop = 0f

    fun start(domain: String, domains: List<String>) {
        draggedDomain = domain
        order = domains
        offset = 0f
        layoutTop = rowTops[domain] ?: 0f
    }

    /**
     * How far to scroll the list in this frame: towards the edge the dragged row is past, proportionally to how far it
     * is past it relative to its height, up to [maxStep]. Zero when the row is within the [viewportSize] at [scroll].
     */
    fun autoScrollStep(scroll: Int, viewportSize: Int, maxStep: Float): Float {
        val domain = draggedDomain ?: return 0f
        val height = rowHeights[domain]?.toFloat()?.takeIf { it > 0f } ?: return 0f
        val top = layoutTop + offset - scroll
        val overflow =
            when {
                top < 0f -> top
                top + height > viewportSize -> top + height - viewportSize
                else -> return 0f
            }
        return sign(overflow) * maxStep * (abs(overflow) / height).coerceAtMost(1f)
    }

    /** Moves the dragged row by [delta], reporting a move each time it passes half of a neighbour. */
    fun drag(delta: Float, onMove: (from: Int, to: Int) -> Unit) {
        val domain = draggedDomain ?: return
        var index = order.indexOf(domain)
        if (index < 0) return
        offset += delta
        while (true) {
            val target = if (offset > 0) index + 1 else index - 1
            val targetHeight = order.getOrNull(target)?.let { rowHeights[it] } ?: break
            if (abs(offset) <= targetHeight / 2f) break
            order = order.toMutableList().apply { add(target, removeAt(index)) }
            onMove(index, target)
            layoutTop += sign(offset) * targetHeight
            offset -= sign(offset) * targetHeight
            index = target
        }
        if (index == 0) offset = offset.coerceAtLeast(0f)
        if (index == order.lastIndex) offset = offset.coerceAtMost(0f)
    }

    fun stop() {
        draggedDomain = null
        offset = 0f
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun AutocompleteListScreenPreview() {
    AutocompleteListScreenSample(
        listOf(
            "mozilla.org",
            "https://www.wikipedia.org",
            "https://edition.cnn.com/2026/12/22/world/" +
                "a-very-long-article-title-that-does-not-fit-on-one-line/index.html",
        )
    )
}

@Preview(name = "empty light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "empty dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun AutocompleteListScreenEmptyPreview() {
    AutocompleteListScreenSample(emptyList())
}

@Composable
private fun AutocompleteListScreenSample(domains: List<String>) {
    FocusTheme {
        AutocompleteListScreen(
            state = AutocompleteListUiState(domains = domains.toCustomDomainItems()),
            onRemoveClick = {},
            onMove = { _, _ -> },
            onMoveUp = {},
            onMoveDown = {},
            onAddClick = {},
            modifier = Modifier.background(colorResource(R.color.settings_background)),
        )
    }
}
