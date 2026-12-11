/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.sports.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Card
import androidx.compose.material3.CardColors
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Shape
import org.mozilla.fenix.theme.FirefoxTheme

private val sportsCardCornerShape: Shape
    @Composable get() = MaterialTheme.shapes.large

/**
 * A sports card for the sports widget that includes a header and a content slot.
 *
 * @param header The header of the card.
 * @param modifier [Modifier] to be applied to the layout of the card.
 * @param shape [Shape] to be applied to this card.
 * @param colors [CardColors] to be applied to this card.
 * @param contentPadding [PaddingValues] to be applied around [content].
 * @param content The content of the card.
 */
@Composable
fun SportsCard(
    header: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    shape: Shape = sportsCardCornerShape,
    colors: CardColors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceBright),
    contentPadding: PaddingValues =
        PaddingValues(
            start = FirefoxTheme.layout.space.static200,
            end = FirefoxTheme.layout.space.static200,
            top = FirefoxTheme.layout.space.static150,
            bottom = FirefoxTheme.layout.space.static200,
        ),
    content: @Composable ColumnScope.() -> Unit,
) {
    Card(
        modifier = modifier,
        shape = shape,
        colors = colors,
    ) {
        header()

        Column(modifier = Modifier.padding(contentPadding)) {
            content()
        }
    }
}
