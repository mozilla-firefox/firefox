/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.base.theme.PreviewThemeProvider
import mozilla.components.compose.base.theme.Theme

/**
 * An horizontally laid out indicator for a [HorizontalPager] with the ability to leave the trail of indicators to show
 * progress, instead of just showing the current one as active.
 *
 * @param pagerState The state object of your [HorizontalPager] to be used to observe the list's state.
 * @param modifier The modifier to apply to this layout.
 * @param activeColor The color of the active page indicator, and the color of previous page indicators in case
 *   [leaveTrail] is set to true.
 * @param inactiveColor The color of page indicators that are inactive.
 * @param leaveTrail Whether to leave the trail of indicators to show progress. This defaults to false and just shows
 *   the current one as active.
 * @param spacing The spacing between each pager indicator in [Dp].
 */
@Composable
fun PagerIndicator(
    pagerState: PagerState,
    modifier: Modifier = Modifier,
    activeColor: Color = MaterialTheme.colorScheme.onSurface,
    inactiveColor: Color = MaterialTheme.colorScheme.inverseOnSurface,
    leaveTrail: Boolean = false,
    spacing: Dp = AcornTheme.layout.space.static100,
) {
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(spacing),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val showActiveModifier: (pageIndex: Int) -> Boolean =
            if (leaveTrail) {
                { it <= pagerState.currentPage }
            } else {
                { it == pagerState.currentPage }
            }

        repeat(pagerState.pageCount) {
            Box(
                modifier =
                    Modifier.size(6.dp)
                        .background(
                            shape = CircleShape,
                            color =
                                if (showActiveModifier(it)) {
                                    activeColor
                                } else {
                                    inactiveColor
                                },
                        )
            )
        }
    }
}

@Preview
@Composable
private fun PagerIndicatorPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    AcornTheme(theme) {
        Surface {
            Column(
                modifier = Modifier.padding(AcornTheme.layout.space.static400),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = "Without trail",
                    style = AcornTheme.typography.caption,
                )

                Spacer(modifier = Modifier.height(AcornTheme.layout.space.static100))

                PagerIndicator(
                    pagerState = rememberPagerState(1, pageCount = { 3 }),
                    modifier = Modifier.align(Alignment.CenterHorizontally),
                    inactiveColor = MaterialTheme.colorScheme.outlineVariant,
                )

                Spacer(modifier = Modifier.height(AcornTheme.layout.space.static200))

                Text(
                    text = "With trail",
                    style = AcornTheme.typography.caption,
                )

                Spacer(modifier = Modifier.height(AcornTheme.layout.space.static100))

                PagerIndicator(
                    pagerState = rememberPagerState(1, pageCount = { 3 }),
                    modifier = Modifier.align(Alignment.CenterHorizontally),
                    inactiveColor = MaterialTheme.colorScheme.outlineVariant,
                    leaveTrail = true,
                )

                Spacer(modifier = Modifier.height(AcornTheme.layout.space.static100))

                Text(
                    text = "Default colors",
                    style = AcornTheme.typography.caption,
                )

                Spacer(modifier = Modifier.height(AcornTheme.layout.space.static100))

                PagerIndicator(
                    pagerState = rememberPagerState(1, pageCount = { 3 }),
                    modifier = Modifier.align(Alignment.CenterHorizontally),
                    inactiveColor = MaterialTheme.colorScheme.outlineVariant,
                )
            }
        }
    }
}
