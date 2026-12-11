/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.sports.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.PreviewLightDark
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * The offboarding card for the sports widget.
 *
 * @param onMatchesAndResults Invoked when "Matches and Results" is selected from the menu.
 * @param onWallpapers Invoked when "Wallpapers" is selected from the menu.
 * @param onShare Invoked when "Share" is selected from the menu.
 * @param onRemove Invoked when "Remove widget" is selected from the menu.
 * @param modifier Modifier to be applied to the layout of the card.
 */
@Composable
fun SportsOffboardingCard(
    onMatchesAndResults: () -> Unit,
    onWallpapers: () -> Unit,
    onShare: () -> Unit,
    onRemove: () -> Unit,
    modifier: Modifier = Modifier,
) {
    SportsCard(
        header = {
            SportsWidgetHeader(
                teamName = stringResource(R.string.wrexham_afc_team_name),
                drawableResId = R.drawable.team_badge_wrexham,
                onMatchesAndResults = onMatchesAndResults,
                onWallpapers = onWallpapers,
                onShare = onShare,
                onRemove = onRemove,
            )
        },
        modifier = modifier,
        contentPadding =
            PaddingValues(
                start = FirefoxTheme.layout.space.static200,
                top = FirefoxTheme.layout.space.static150,
            ),
    ) {
        Row(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.weight(1f).padding(bottom = FirefoxTheme.layout.space.static200)) {
                Text(
                    text = stringResource(R.string.wrex_widget_offboarding_title),
                    color = MaterialTheme.colorScheme.onSurface,
                    style = FirefoxTheme.typography.headline7,
                )

                Text(
                    text = stringResource(R.string.wrex_widget_offboarding_description),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = FirefoxTheme.typography.body2,
                )
            }

            Image(
                painter = painterResource(R.drawable.kit_soccer),
                contentDescription = null,
                modifier = Modifier.align(Alignment.Bottom),
            )
        }
    }
}

@Composable
@PreviewLightDark
private fun SportsOffboardingCardPreview() {
    FirefoxTheme {
        SportsOffboardingCard(
            onMatchesAndResults = {},
            onWallpapers = {},
            onShare = {},
            onRemove = {},
        )
    }
}
