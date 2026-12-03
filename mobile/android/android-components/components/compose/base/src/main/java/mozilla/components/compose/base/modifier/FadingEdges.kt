/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.modifier

import androidx.compose.animation.core.EaseInOut
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp

private const val FADE_STEPS = 8

/** Opaque-to-transparent color stops on an ease-in-out curve. */
private fun easedFadeColors(): List<Color> =
    (0..FADE_STEPS).map { step -> Color.Black.copy(alpha = EaseInOut.transform(step.toFloat() / FADE_STEPS)) }

/**
 * Fades the content out towards its end edge (right in left-to-right layouts, left in right-to-left), so that content
 * clipped at that edge dissolves into whatever is drawn behind it instead of ending on a hard line.
 *
 * @param fadeWidth The distance over which the content fades out.
 * @param endFadeStart Distance from the end edge where the end fade starts. The content beyond it is hidden.
 */
fun Modifier.horizontalFadingEdge(
    fadeWidth: Dp,
    endFadeStart: Dp = 0.dp,
): Modifier = graphicsLayer {
    compositingStrategy = CompositingStrategy.Offscreen
}
    .drawWithCache {
        val fadeWidthPx = fadeWidth.toPx().coerceAtMost(size.width / 2)
        val endInset = endFadeStart.toPx().coerceIn(0f, size.width - fadeWidthPx)
        val mask =
            if (layoutDirection == LayoutDirection.Rtl) {
                Brush.horizontalGradient(easedFadeColors(), startX = endInset, endX = endInset + fadeWidthPx)
            } else {
                Brush.horizontalGradient(
                    easedFadeColors().reversed(),
                    startX = size.width - endInset - fadeWidthPx,
                    endX = size.width - endInset,
                )
            }

        onDrawWithContent {
            drawContent()
            drawRect(brush = mask, blendMode = BlendMode.DstIn)
        }
    }

/**
 * Fades the content out towards its top and bottom edges, so that content clipped at those edges dissolves into
 * whatever is drawn behind it instead of ending on a hard line.
 *
 * @param fadeLength The distance over which the content fades out at each edge.
 * @param topFadeStart Distance from the top edge, in pixels, where the top fade starts. The content above it is hidden.
 */
fun Modifier.verticalFadingEdges(
    fadeLength: Dp,
    topFadeStart: () -> Float = { 0f },
): Modifier = graphicsLayer {
    compositingStrategy = CompositingStrategy.Offscreen
}
    .drawWithCache {
        val fadeHeight = fadeLength.toPx().coerceAtMost(size.height / 2)
        val fadeSize = Size(size.width, fadeHeight)
        val fadeColors = easedFadeColors()
        val topMask = Brush.verticalGradient(fadeColors, startY = 0f, endY = fadeHeight)
        val bottomMask =
            Brush.verticalGradient(fadeColors.reversed(), startY = size.height - fadeHeight, endY = size.height)

        // The top fade's position can change on every frame, e.g. while scrolling, so it is read when drawing and
        // applied by moving the cached top mask, rather than rebuilding the cache.
        onDrawWithContent {
            drawContent()
            val topFadeTop = topFadeStart().coerceIn(0f, size.height - fadeHeight)
            if (topFadeTop > 0f) {
                drawRect(color = Color.Transparent, size = Size(size.width, topFadeTop), blendMode = BlendMode.DstIn)
            }
            translate(top = topFadeTop) { drawRect(brush = topMask, size = fadeSize, blendMode = BlendMode.DstIn) }
            drawRect(
                brush = bottomMask,
                topLeft = Offset(0f, size.height - fadeHeight),
                size = fadeSize,
                blendMode = BlendMode.DstIn,
            )
        }
    }
