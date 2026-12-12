/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.theme.animation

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

/** Acorn motion stagger tokens, in milliseconds. */
object AcornStagger {

    /** Stagger delay applied between sequential child animations to create cascading motion effects. */
    val short = 20

    internal val all: List<Int> = listOf(short)

    internal val allDisplayNames: List<String> = listOf("short")
}

private const val STAGGERED_CHILD_COUNT = 5

private class AcornStaggerPreviewParameterProvider : PreviewParameterProvider<Int> {

    override val values: Sequence<Int>
        get() = AcornStagger.all.asSequence()

    override fun getDisplayName(index: Int): String =
        "${AcornStagger.allDisplayNames[index]} (${AcornStagger.all[index]} ms)"
}

@Composable
private fun StaggeredSliders(stagger: Int) {
    repeat(STAGGERED_CHILD_COUNT) { index ->
        AnimationPreviewSlider(
            durationMillis = 1500,
            easing = AcornEasing.standard,
            startOffsetMillis = index * stagger,
        )
    }
}

@Preview
@Composable
private fun StaggerPreview(@PreviewParameter(AcornStaggerPreviewParameterProvider::class) stagger: Int) {
    AcornTheme {
        Surface {
            Column(modifier = Modifier.padding(all = 16.dp)) {
                StaggeredSliders(stagger = stagger)
            }
        }
    }
}

@Preview
@Composable
private fun AllStaggersPreview() {
    AcornTheme {
        Surface {
            Column(modifier = Modifier.padding(all = 16.dp)) {
                AcornStagger.all.forEachIndexed { index, stagger ->
                    Text(text = "${AcornStagger.allDisplayNames[index]} ($stagger ms)")

                    StaggeredSliders(stagger = stagger)
                }
            }
        }
    }
}
