/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.onboarding.view

import androidx.compose.foundation.LocalOverscrollFactory
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.mozilla.fenix.compose.ScrollIndicator
import org.mozilla.fenix.theme.FirefoxTheme

private const val TOP_SPACER_WEIGHT = 0.1f
private val CONTENT_START_PADDING = 20.dp
private val CONTENT_SPACING = 36.dp

internal object OnboardingCardDefaults {
    val ContentArrangement: Arrangement.Vertical = Arrangement.spacedBy(CONTENT_SPACING)

    val ContentPadding: PaddingValues
        @Composable get() = PaddingValues(start = CONTENT_START_PADDING, end = FirefoxTheme.layout.space.static400)
}

/**
 * The card layout shared by the onboarding pages: a scrollable [content] area with a [footer] pinned below it.
 *
 * @param isSmallDevice Whether to apply layout optimizations for constrained screen heights.
 * @param modifier The [Modifier] to be applied to the card.
 * @param contentPadding The padding around the scrollable content.
 * @param contentArrangement The vertical arrangement of the scrollable content.
 * @param contentAlignment The horizontal alignment of the scrollable content.
 * @param footer The content that stays visible below the scrollable area.
 * @param content The scrollable content of the card.
 */
@Composable
internal fun OnboardingCard(
    isSmallDevice: Boolean,
    modifier: Modifier = Modifier,
    contentPadding: PaddingValues = OnboardingCardDefaults.ContentPadding,
    contentArrangement: Arrangement.Vertical = OnboardingCardDefaults.ContentArrangement,
    contentAlignment: Alignment.Horizontal = Alignment.Start,
    footer: @Composable ColumnScope.() -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceBright),
        elevation = CardDefaults.cardElevation(if (isSmallDevice) 0.dp else 6.dp),
    ) {
        Column(
            modifier =
                Modifier.padding(
                    horizontal = FirefoxTheme.layout.space.static200,
                    vertical = if (isSmallDevice) 0.dp else FirefoxTheme.layout.space.static300,
                ),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (isSmallDevice) {
                Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))
            } else {
                Spacer(modifier = Modifier.weight(TOP_SPACER_WEIGHT))
            }

            val scrollState = rememberScrollState()

            // Use a Box to overlay the scroll indicator on top of the content, aligned at the end.
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                CompositionLocalProvider(LocalOverscrollFactory provides null) {
                    Column(
                        modifier = Modifier.fillMaxSize().verticalScroll(scrollState).padding(contentPadding),
                        verticalArrangement = contentArrangement,
                        horizontalAlignment = contentAlignment,
                        content = content,
                    )

                    ScrollIndicator(
                        scrollState = scrollState,
                        modifier = Modifier.align(Alignment.CenterEnd),
                        enabled = isSmallDevice,
                    )
                }
            }

            footer()
        }
    }
}
