/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.sports.ui

import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.button.FilledButton
import mozilla.components.compose.base.button.IconButton
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * The onboarding card for the sports widget.
 *
 * @param onGetStartedClicked Invoked when the user presses the "Get started" button.
 * @param onCloseClicked Invoked when the user closes the onboarding card.
 * @param modifier Modifier to be applied to the layout of the card.
 */
@Composable
fun SportsOnboardingCard(
    onGetStartedClicked: () -> Unit,
    onCloseClicked: () -> Unit,
    modifier: Modifier = Modifier,
) {
    SportsOnboardingCardContent(
        onGetStartedClicked = onGetStartedClicked,
        onCloseClicked = onCloseClicked,
        modifier = modifier,
    )
}

/**
 * The alternative onboarding card for the sports widget.
 *
 * @param onGetStartedClicked Invoked when the user presses the "Get started" button.
 * @param onCloseClicked Invoked when the user closes the onboarding card.
 * @param modifier Modifier to be applied to the layout of the card.
 */
@Composable
fun SportsAlternativeOnboardingCard(
    onGetStartedClicked: () -> Unit,
    onCloseClicked: () -> Unit,
    modifier: Modifier = Modifier,
) {
    SportsOnboardingCardContent(
        onGetStartedClicked = onGetStartedClicked,
        onCloseClicked = onCloseClicked,
        modifier = modifier,
        backgroundImage = R.drawable.sports_onboarding_card_background,
    )
}

@Composable
private fun SportsOnboardingCardContent(
    onGetStartedClicked: () -> Unit,
    onCloseClicked: () -> Unit,
    modifier: Modifier = Modifier,
    @DrawableRes backgroundImage: Int? = null,
) {
    val titleColor = if (backgroundImage != null) Color.White else MaterialTheme.colorScheme.onSurface
    val bodyColor = if (backgroundImage != null) Color.White else MaterialTheme.colorScheme.onSurfaceVariant

    Card(
        modifier = modifier,
        shape = MaterialTheme.shapes.extraSmall,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceBright),
    ) {
        Box {
            backgroundImage?.let {
                Image(
                    painter = painterResource(it),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.matchParentSize(),
                )
            }

            IconButton(
                onClick = onCloseClicked,
                modifier = Modifier.align(Alignment.TopEnd),
                contentDescription = stringResource(R.string.wrex_widget_remove_widget),
            ) {
                Icon(
                    painter = painterResource(iconsR.drawable.mozac_ic_cross_24),
                    contentDescription = null,
                    tint = titleColor,
                )
            }

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier =
                    Modifier.padding(
                        horizontal = FirefoxTheme.layout.space.static200,
                        vertical = FirefoxTheme.layout.space.static150,
                    ),
            ) {
                Image(
                    painter = painterResource(R.drawable.team_badge_wrexham),
                    contentDescription = null,
                    modifier = Modifier.size(80.dp),
                )

                Spacer(Modifier.height(FirefoxTheme.layout.space.static200))

                Text(
                    text =
                        stringResource(
                            R.string.wrex_widget_onboarding_title,
                            stringResource(R.string.wrexham_afc_team_name),
                        ),
                    color = titleColor,
                    textAlign = TextAlign.Center,
                    style = FirefoxTheme.typography.headline6,
                )

                Spacer(Modifier.height(FirefoxTheme.layout.space.static100))

                Text(
                    text = stringResource(R.string.wrex_widget_onboarding_description),
                    color = bodyColor,
                    textAlign = TextAlign.Center,
                    style = FirefoxTheme.typography.body2,
                )

                Spacer(Modifier.height(FirefoxTheme.layout.space.static300))

                FilledButton(
                    text = stringResource(R.string.wrex_widget_get_started),
                    onClick = onGetStartedClicked,
                    modifier = Modifier.fillMaxWidth(),
                    containerColor = MaterialTheme.colorScheme.secondary,
                    contentColor = MaterialTheme.colorScheme.onSecondary,
                )
            }
        }
    }
}

@PreviewLightDark
@Composable
private fun SportsOnboardingCardPreview() {
    FirefoxTheme {
        Column(modifier = Modifier.padding(FirefoxTheme.layout.space.static100)) {
            SportsOnboardingCard(onGetStartedClicked = {}, onCloseClicked = {})
            Spacer(Modifier.height(FirefoxTheme.layout.space.static100))
            SportsAlternativeOnboardingCard(onGetStartedClicked = {}, onCloseClicked = {})
        }
    }
}
