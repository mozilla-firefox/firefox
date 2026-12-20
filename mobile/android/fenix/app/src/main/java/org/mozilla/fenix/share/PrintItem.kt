/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.share

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.dp
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * A Print item.
 *
 * @param onClick event handler when the print item is clicked.
 */
@Composable
fun PrintItem(onClick: () -> Unit) {
    Surface {
        Row(
            modifier = Modifier.height(56.dp).fillMaxWidth().clickable(onClick = onClick),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Spacer(Modifier.width(FirefoxTheme.layout.space.static200))

            Icon(
                painter = painterResource(iconsR.drawable.mozac_ic_print_24),
                contentDescription = null,
            )

            Spacer(Modifier.width(FirefoxTheme.layout.space.static400))

            Text(
                text = stringResource(R.string.menu_print),
                style = FirefoxTheme.typography.subtitle1,
            )
        }
    }
}

@Composable
@PreviewLightDark
private fun PrintItemPreview() {
    FirefoxTheme {
        PrintItem {}
    }
}
