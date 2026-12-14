/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.theme.animation

import androidx.compose.animation.core.LinearEasing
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

/** Acorn motion duration tokens, in milliseconds. */
object AcornDuration {

    /** For small, quick changes like selection controls, ripples and icon swaps. */
    val short1 = 50

    /** For small, quick changes like selection controls, ripples and icon swaps. */
    val short2 = 100

    /** For small, quick changes like selection controls, ripples and icon swaps. */
    val short3 = 150

    /** For small, quick changes like selection controls, ripples and icon swaps. */
    val short4 = 200

    /** For elements that change size or move within a small area, like a card expanding or a menu opening. */
    val medium1 = 250

    /** For elements that change size or move within a small area, like a card expanding or a menu opening. */
    val medium2 = 300

    /** For elements that change size or move within a small area, like a card expanding or a menu opening. */
    val medium3 = 350

    /** For elements that change size or move within a small area, like a card expanding or a menu opening. */
    val medium4 = 400

    /** For large transitions that cover most of the screen, like a full-screen page change. */
    val long1 = 450

    /** For large transitions that cover most of the screen, like a full-screen page change. */
    val long2 = 500

    /** For large transitions that cover most of the screen, like a full-screen page change. */
    val long3 = 550

    /** For large transitions that cover most of the screen, like a full-screen page change. */
    val long4 = 600

    /** For slow, ambient motion such as background or loading effects. Use sparingly. */
    val extraLong1 = 700

    /** For slow, ambient motion such as background or loading effects. Use sparingly. */
    val extraLong2 = 800

    /** For slow, ambient motion such as background or loading effects. Use sparingly. */
    val extraLong3 = 900

    /** For slow, ambient motion such as background or loading effects. Use sparingly. */
    val extraLong4 = 1000

    internal val all: List<Int> =
        listOf(
            short1,
            short2,
            short3,
            short4,
            medium1,
            medium2,
            medium3,
            medium4,
            long1,
            long2,
            long3,
            long4,
            extraLong1,
            extraLong2,
            extraLong3,
            extraLong4,
        )

    internal val allDisplayNames: List<String> =
        listOf(
            "short1",
            "short2",
            "short3",
            "short4",
            "medium1",
            "medium2",
            "medium3",
            "medium4",
            "long1",
            "long2",
            "long3",
            "long4",
            "extraLong1",
            "extraLong2",
            "extraLong3",
            "extraLong4",
        )
}

private class AcornDurationPreviewParameterProvider : PreviewParameterProvider<Int> {

    override val values: Sequence<Int>
        get() = AcornDuration.all.asSequence()

    override fun getDisplayName(index: Int): String =
        "${AcornDuration.allDisplayNames[index]} (${AcornDuration.all[index]} ms)"
}

@Preview
@Composable
private fun DurationPreview(@PreviewParameter(AcornDurationPreviewParameterProvider::class) duration: Int) {
    AcornTheme {
        Surface {
            AnimationPreviewSlider(
                durationMillis = duration,
                easing = LinearEasing,
                modifier = Modifier.padding(all = 16.dp),
            )
        }
    }
}

@Preview(heightDp = 1200)
@Composable
private fun AllDurationsPreview() {
    AcornTheme {
        Surface {
            Column(modifier = Modifier.padding(all = 16.dp)) {
                AcornDuration.all.forEachIndexed { index, duration ->
                    Text(text = "${AcornDuration.allDisplayNames[index]} ($duration ms)")

                    AnimationPreviewSlider(durationMillis = duration, easing = LinearEasing)
                }
            }
        }
    }
}
