/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.ui

import android.graphics.drawable.Drawable
import androidx.appcompat.content.res.AppCompatResources
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.WindowInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.constrainWidth
import androidx.compose.ui.unit.dp
import com.google.accompanist.drawablepainter.rememberDrawablePainter
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import mozilla.components.compose.base.badge.BadgedIcon
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarInteraction
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarInteraction.BrowserToolbarEvent
import mozilla.components.ui.icons.R as iconsR

const val RESIZE_DURATION_MILLIS = 300
const val ANIMATION_DELAY_MILLIS = 400L
internal const val WINDOW_FOCUS_TIMEOUT_MILLIS = 10_000L

/**
 * A transient pill-shaped button that grows from a circle around its [icon] to show a [text] label, then after
 * [delayMillis] shrinks back while the label and pill fade out, causing the parent to reflow its children. The
 * animation starts once the window has focus, or after [WINDOW_FOCUS_TIMEOUT_MILLIS] without it.
 *
 * @param icon The main icon to display.
 * @param overlayIcon A smaller optional icon overlaid at the bottom-end of [icon].
 * @param text The label text shown initially beside the icon.
 * @param contentDescription Accessibility content description for the button.
 * @param delayMillis How long the pill stays expanded before collapsing, in milliseconds.
 * @param animated Whether to animate the expanding and collapsing or present in 'post-animation' state.
 * @param highlighted Whether a highlight badge should be drawn on top of [icon].
 * @param onClick Interaction dispatched when the button is tapped.
 * @param onInteraction Callback for dispatching [BrowserToolbarEvent]s to the store.
 * @param testTag Optional test tag for this button.
 * @param onAnimationShown Optional [BrowserToolbarEvent] dispatched via [onInteraction] once the label is fully
 *   visible.
 * @param onAnimationFinished Optional [BrowserToolbarEvent] dispatched via [onInteraction] once the pill has fully
 *   collapsed on screen (or immediately, if [animated] is false).
 */
@Suppress("CognitiveComplexMethod")
@Composable
internal fun AnimatedPillButton(
    icon: Drawable,
    overlayIcon: Drawable? = null,
    text: String,
    contentDescription: String,
    delayMillis: Long = ANIMATION_DELAY_MILLIS,
    animated: Boolean = true,
    highlighted: Boolean = false,
    onClick: BrowserToolbarInteraction,
    onInteraction: (BrowserToolbarEvent) -> Unit,
    testTag: String? = null,
    onAnimationShown: BrowserToolbarEvent? = null,
    onAnimationFinished: BrowserToolbarEvent? = null,
) {
    // refactoring planned in https://bugzilla.mozilla.org/show_bug.cgi?id=2030770
    val windowInfo = LocalWindowInfo.current
    val expansion = remember { Animatable(0f) }

    // We use a single background color for both the pill and overlay background so that they match.
    val colors = MaterialTheme.colorScheme
    val containerColor = { lerp(colors.surfaceContainerHighest, colors.surfaceContainerLowest, expansion.value) }

    LaunchedEffect(Unit) {
        if (animated) {
            windowInfo.awaitFocus()
            expansion.animateTo(1f, tween(durationMillis = RESIZE_DURATION_MILLIS))
            onAnimationShown?.let(onInteraction)
            delay(delayMillis)
            expansion.animateTo(0f, tween(durationMillis = RESIZE_DURATION_MILLIS))
        }

        onAnimationFinished?.let(onInteraction)
    }

    Box(
        contentAlignment = Alignment.Center,
        modifier =
            Modifier.padding(horizontal = AcornTheme.layout.space.static50)
                .height(40.dp)
                .expandingWidth { expansion.value }
                .clip(CircleShape)
                .drawBehind { drawRect(containerColor()) }
                .clickable {
                    if (onClick is BrowserToolbarEvent) {
                        onInteraction(onClick)
                    }
                }
                .semantics(mergeDescendants = true) {
                    this.contentDescription = contentDescription
                    if (testTag != null) {
                        this.testTag = testTag
                    }
                },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AcornTheme.layout.space.static100),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LayeredIcon(
                painter = rememberDrawablePainter(icon),
                overlayPainter = overlayIcon?.let { rememberDrawablePainter(it) },
                overlayBackground = containerColor,
                isHighlighted = highlighted,
            )

            Spacer(modifier = Modifier.width(AcornTheme.layout.space.static50))

            Text(
                text = text,
                modifier = Modifier.graphicsLayer { alpha = expansion.value },
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.tertiary,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}

/** Suspends until the window has focus, for at most [WINDOW_FOCUS_TIMEOUT_MILLIS]. */
internal suspend fun WindowInfo.awaitFocus() {
    withTimeoutOrNull(WINDOW_FOCUS_TIMEOUT_MILLIS) { snapshotFlow { isWindowFocused }.first { it } }
}

private val COLLAPSED_WIDTH = 40.dp

// Sizing during layout means the full width is never shown before the pill starts growing.
private fun Modifier.expandingWidth(expansion: () -> Float) = layout { measurable, constraints ->
    val collapsed = COLLAPSED_WIDTH.roundToPx()
    val expanded = measurable.maxIntrinsicWidth(constraints.maxHeight).coerceAtMost(constraints.maxWidth)
    val width = constraints.constrainWidth(collapsed + ((expanded - collapsed) * expansion()).roundToInt())
    val placeable = measurable.measure(Constraints.fixed(width, constraints.maxHeight))

    layout(width, placeable.height) { placeable.place(0, 0) }
}

/**
 * Renders an icon with an optional [overlayPainter] icon layered at the bottom-end corner.
 *
 * @param painter The main icon.
 * @param overlayPainter The optional overlay icon layered at the bottom-end corner.
 * @param tint Tint applied to [painter].
 * @param overlayTint Tint applied to [overlayPainter].
 * @param overlayBackground Returns the solid fill drawn behind [overlayPainter] to occlude the base icon.
 * @param isHighlighted Whether to render a highlight badge.
 */
@Composable
private fun LayeredIcon(
    painter: Painter,
    overlayPainter: Painter?,
    tint: Color = MaterialTheme.colorScheme.onSurface,
    overlayTint: Color = MaterialTheme.colorScheme.tertiary,
    overlayBackground: () -> Color,
    isHighlighted: Boolean = false,
) {
    Box {
        BadgedIcon(
            painter = painter,
            isHighlighted = isHighlighted,
            tint = tint,
        )

        if (overlayPainter != null) {
            Icon(
                painter = overlayPainter,
                contentDescription = null,
                modifier =
                    Modifier.align(Alignment.BottomEnd).padding(end = 1.dp).size(11.dp).clip(CircleShape).drawBehind {
                        drawRect(overlayBackground())
                    },
                tint = overlayTint,
            )
        }
    }
}

@PreviewLightDark
@Composable
private fun AnimatedPillButtonPreview() {
    AcornTheme {
        AnimatedPillButton(
            icon =
                AppCompatResources.getDrawable(
                    LocalContext.current,
                    iconsR.drawable.mozac_ic_shield_checkmark_24,
                )!!,
            overlayIcon =
                AppCompatResources.getDrawable(
                    LocalContext.current,
                    iconsR.drawable.mozac_ic_globe_24,
                )!!,
            text = "VPN On",
            contentDescription = "VPN On",
            onClick = object : BrowserToolbarEvent {},
            onInteraction = {},
        )
    }
}

@PreviewLightDark
@Composable
private fun AnimatedPillButtonHighlightedPreview() {
    AcornTheme {
        AnimatedPillButton(
            icon =
                AppCompatResources.getDrawable(
                    LocalContext.current,
                    iconsR.drawable.mozac_ic_shield_checkmark_24,
                )!!,
            overlayIcon =
                AppCompatResources.getDrawable(
                    LocalContext.current,
                    iconsR.drawable.mozac_ic_globe_24,
                )!!,
            text = "VPN On",
            contentDescription = "VPN On",
            highlighted = true,
            onClick = object : BrowserToolbarEvent {},
            onInteraction = {},
        )
    }
}
