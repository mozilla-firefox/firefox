/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.ui

import androidx.appcompat.content.res.AppCompatResources
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.google.accompanist.drawablepainter.rememberDrawablePainter
import mozilla.components.compose.base.badge.BadgedIcon
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.browser.toolbar.concept.Action.ShieldCheckRevealAction
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarInteraction.BrowserToolbarEvent
import mozilla.components.ui.icons.R as iconsR

private const val CHECK_DRAWN_MILLIS = 950
private const val CHECK_RETURN_START_MILLIS = 1900
private const val CHECK_TINT_END_MILLIS = 2300
private const val CHECK_TIMELINE_MILLIS = 2350

private const val CHECK_SCALE_INCREASE = 0.35f

private val ShieldRevealEasing = CubicBezierEasing(0.2f, 0f, 0f, 1f)

private val ICON_SIZE = 24.dp
private const val ICON_VIEWPORT_SIZE = 24f
private val CheckStroke = Stroke(width = 1.75f, cap = StrokeCap.Round, join = StrokeJoin.Round)

/**
 * The secure shield button playing its one-shot check mark animation. It has the same size as the static button. The
 * animation starts once the window has focus, or after [WINDOW_FOCUS_TIMEOUT_MILLIS] without it.
 *
 * @param action The [ShieldCheckRevealAction] to show.
 * @param onInteraction Callback for handling [BrowserToolbarEvent]s on user interactions.
 */
@Composable
internal fun ShieldCheckReveal(
    action: ShieldCheckRevealAction,
    onInteraction: (BrowserToolbarEvent) -> Unit,
) {
    val windowInfo = LocalWindowInfo.current
    val progress = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        windowInfo.awaitFocus()
        progress.playUntil(CHECK_DRAWN_MILLIS)
        onInteraction(action.onAnimationShown)
        progress.playUntil(CHECK_TIMELINE_MILLIS)
        onInteraction(action.onAnimationFinished)
    }

    val context = LocalContext.current
    val colors = MaterialTheme.colorScheme
    val shield =
        rememberDrawablePainter(
            remember(context) {
                AppCompatResources.getDrawable(context, iconsR.drawable.mozac_ic_shield_checkmark_24)
            }
        )
    val outline =
        rememberDrawablePainter(
            remember(context) { AppCompatResources.getDrawable(context, iconsR.drawable.mozac_ic_shield_24) }
        )
    val staticShield =
        remember(shield, colors, progress) {
            TintedPainter(shield) { colors.onSurface.copy(alpha = 1f - checkTint(progress.value)) }
        }
    val accentOutline =
        remember(outline, colors, progress) {
            TintedPainter(outline) { colors.tertiary.copy(alpha = checkTint(progress.value)) }
        }

    IconButton(
        onClick = { onInteraction(action.onClick) },
        contentDescription = action.contentDescription,
        modifier = action.testTag?.let { Modifier.testTag(it) } ?: Modifier,
    ) {
        Box(
            modifier =
                Modifier.graphicsLayer {
                    val scale = checkScale(progress.value)
                    scaleX = scale
                    scaleY = scale
                }
        ) {
            Icon(painter = accentOutline, contentDescription = null, tint = Color.Unspecified)
            CheckMark(timeline = { progress.value }, color = colors.tertiary)
            BadgedIcon(painter = staticShield, isHighlighted = action.highlighted, tint = Color.Unspecified)
        }
    }
}

private suspend fun Animatable<Float, AnimationVector1D>.playUntil(millis: Int) {
    animateTo(millis.toFloat(), tween(durationMillis = millis - value.toInt(), easing = LinearEasing))
}

@Composable
private fun CheckMark(
    timeline: () -> Float,
    color: Color,
) {
    // The center line of the check mark from mozac_ic_shield_checkmark_24, which is a filled shape and can't be
    // trimmed.
    val pathMeasure = remember {
        PathMeasure().apply {
            setPath(
                Path().apply {
                    moveTo(8.876f, 12.47f)
                    lineTo(11.204f, 14.798f)
                    lineTo(15.126f, 10.876f)
                },
                false,
            )
        }
    }
    val drawnPath = remember { Path() }

    Canvas(modifier = Modifier.size(ICON_SIZE)) {
        val t = timeline()
        drawnPath.reset()
        pathMeasure.getSegment(0f, checkTrim(t) * pathMeasure.length, drawnPath, true)

        scale(scale = size.width / ICON_VIEWPORT_SIZE, pivot = Offset.Zero) {
            drawPath(
                path = drawnPath,
                color = color,
                alpha = checkFade(t) * checkTint(t),
                style = CheckStroke,
            )
        }
    }
}

private class TintedPainter(
    private val painter: Painter,
    private val tint: () -> Color,
) : Painter() {
    override val intrinsicSize: Size
        get() = painter.intrinsicSize

    override fun DrawScope.onDraw() {
        with(painter) { draw(size, colorFilter = ColorFilter.tint(tint())) }
    }
}

internal fun checkTint(t: Float): Float =
    eased(t, startMillis = 0, endMillis = 400) -
        eased(t, startMillis = CHECK_RETURN_START_MILLIS, endMillis = CHECK_TINT_END_MILLIS)

internal fun checkScale(t: Float): Float =
    1f +
        CHECK_SCALE_INCREASE *
            (eased(t, startMillis = 0, endMillis = 450) -
                eased(t, startMillis = CHECK_RETURN_START_MILLIS, endMillis = CHECK_TIMELINE_MILLIS))

internal fun checkFade(t: Float): Float = eased(t, startMillis = 500, endMillis = 600)

internal fun checkTrim(t: Float): Float = eased(t, startMillis = 550, endMillis = CHECK_DRAWN_MILLIS)

private fun eased(
    t: Float,
    startMillis: Int,
    endMillis: Int,
): Float = ShieldRevealEasing.transform(((t - startMillis) / (endMillis - startMillis)).coerceIn(0f, 1f))
