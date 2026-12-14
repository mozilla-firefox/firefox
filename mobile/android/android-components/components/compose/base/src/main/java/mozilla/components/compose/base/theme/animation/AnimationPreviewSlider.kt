/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.theme.animation

import androidx.compose.animation.core.Easing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.StartOffset
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.material3.Slider
import androidx.compose.material3.rememberSliderState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier

/**
 * A non-interactive [Slider] that animates back and forth forever, for previewing motion tokens.
 *
 * @param durationMillis Duration of one pass from start to end.
 * @param easing Easing curve applied to each pass.
 * @param modifier [Modifier] applied to the slider.
 * @param startOffsetMillis Delay before this slider's first pass, used to preview staggers.
 */
@Composable
internal fun AnimationPreviewSlider(
    durationMillis: Int,
    easing: Easing,
    modifier: Modifier = Modifier,
    startOffsetMillis: Int = 0,
) {
    val infiniteTransition = rememberInfiniteTransition()
    val progress by
        infiniteTransition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec =
                infiniteRepeatable(
                    animation = tween(durationMillis = durationMillis, easing = easing),
                    repeatMode = RepeatMode.Reverse,
                    initialStartOffset = StartOffset(offsetMillis = startOffsetMillis),
                ),
        )

    val sliderState = rememberSliderState()

    SideEffect(progress) {
        sliderState.value = progress
    }

    Slider(
        state = sliderState,
        onValueChange = {},
        modifier = modifier,
    )
}
