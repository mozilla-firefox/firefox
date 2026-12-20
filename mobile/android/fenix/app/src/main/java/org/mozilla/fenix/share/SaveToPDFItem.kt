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
 * A save to PDF item.
 *
 * @param onClick event handler when the save to PDF item is clicked.
 */
@Composable
fun SaveToPDFItem(onClick: () -> Unit) {
    Surface {
        Row(
            modifier = Modifier.height(56.dp).fillMaxWidth().clickable(onClick = onClick),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Spacer(Modifier.width(FirefoxTheme.layout.space.static200))

            Icon(
                painter = painterResource(iconsR.drawable.mozac_ic_download_24),
                contentDescription = null,
            )

            Spacer(Modifier.width(FirefoxTheme.layout.space.static400))

            Text(
                text = stringResource(R.string.share_save_to_pdf),
                style = FirefoxTheme.typography.subtitle1,
            )
        }
    }
}

@Composable
@PreviewLightDark
private fun SaveToPDFItemPreview() {
    FirefoxTheme {
        SaveToPDFItem {}
    }
}
