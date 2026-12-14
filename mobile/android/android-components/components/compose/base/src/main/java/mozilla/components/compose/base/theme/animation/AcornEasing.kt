/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.theme.animation

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.tooling.preview.PreviewParameterProvider
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.theme.AcornTheme

/** Acorn motion easing tokens. */
object AcornEasing {

    /** Default curve for small, functional transitions where elements begin and end on screen. */
    val standard: Easing = CubicBezierEasing(0.20f, 0.00f, 0.00f, 1.00f)

    /** For elements entering the screen. They arrive at full speed and slow to a stop. */
    val standardDecelerate: Easing = CubicBezierEasing(0.00f, 0.00f, 0.00f, 1.00f)

    /** For elements leaving the screen for good. They start slowly and speed up as they exit. */
    val standardAccelerate: Easing = CubicBezierEasing(0.30f, 0.00f, 1.00f, 1.00f)

    /** Default curve for expressive transitions where elements begin and end on screen. */
    val emphasized: Easing = CubicBezierEasing(0.05f, 0.70f, 0.10f, 1.00f)

    /** For expressive entrances. Elements arrive quickly and settle gently. */
    val emphasizedDecelerate: Easing = CubicBezierEasing(0.05f, 0.70f, 0.10f, 1.00f)

    /** For expressive exits. Elements start slowly and speed up as they leave. */
    val emphasizedAccelerate: Easing = CubicBezierEasing(0.30f, 0.00f, 0.80f, 0.15f)

    internal val all: List<Easing> =
        listOf(
            standard,
            standardDecelerate,
            standardAccelerate,
            emphasized,
            emphasizedDecelerate,
            emphasizedAccelerate,
        )

    internal val allDisplayNames: List<String> =
        listOf(
            "standard",
            "standardDecelerate",
            "standardAccelerate",
            "emphasized",
            "emphasizedDecelerate",
            "emphasizedAccelerate",
        )
}

private class AcornEasingPreviewParameterProvider : PreviewParameterProvider<Easing> {

    override val values: Sequence<Easing>
        get() = AcornEasing.all.asSequence()

    override fun getDisplayName(index: Int): String = AcornEasing.allDisplayNames[index]
}

@Preview
@Composable
private fun EasingPreview(@PreviewParameter(AcornEasingPreviewParameterProvider::class) easing: Easing) {
    AcornTheme {
        Surface {
            AnimationPreviewSlider(
                durationMillis = AcornDuration.long2,
                easing = easing,
                modifier = Modifier.padding(all = 16.dp),
            )
        }
    }
}

@Preview
@Composable
private fun AllEasingsPreview() {
    AcornTheme {
        Surface {
            Column(modifier = Modifier.padding(all = 16.dp)) {
                AcornEasing.all.forEachIndexed { index, easing ->
                    Text(text = AcornEasing.allDisplayNames[index])

                    AnimationPreviewSlider(durationMillis = 3000, easing = easing)
                }
            }
        }
    }
}
