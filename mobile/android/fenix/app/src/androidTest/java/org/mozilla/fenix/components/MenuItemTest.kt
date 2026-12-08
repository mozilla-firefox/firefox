/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components

import android.graphics.Bitmap
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.core.graphics.get
import mozilla.components.compose.base.list.IconListItem
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertFalse
import org.junit.Rule
import org.junit.Test
import org.mozilla.fenix.theme.FirefoxTheme

class MenuItemTest {
    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun testIconListItemIconUntintedArgumentRespected() {
        with(composeTestRule) {
            setContent {
                Column(
                    Modifier.background(color = MaterialTheme.colorScheme.surfaceBright)
                        .padding(FirefoxTheme.layout.space.static200)
                ) {
                    IconListItem(
                        label = "Test Label",
                        beforeIconPainter = painterResource(iconsR.drawable.mozac_ic_shield_slash_multicolor_24),
                        beforeIconTint = Color.Unspecified,
                        enabled = true,
                        modifier = Modifier.testTag("NoTint"),
                    )
                    IconListItem(
                        label = "Test Label",
                        beforeIconPainter = painterResource(iconsR.drawable.mozac_ic_shield_slash_multicolor_24),
                        enabled = true,
                        modifier = Modifier.testTag("DefaultTint"),
                    )
                }
            }
            val untintedIconListItem =
                onNode(hasTestTag("NoTint"), useUnmergedTree = true).captureToImage().asAndroidBitmap()
            val defaultTintedIconListItem =
                onNode(hasTestTag("DefaultTint"), useUnmergedTree = true).captureToImage().asAndroidBitmap()

            assertFalse(untintedIconListItem.sameColorsAs(defaultTintedIconListItem))
        }
    }

    fun Bitmap.sameColorsAs(other: Bitmap): Boolean {
        for (x in 0 until this.width) {
            for (y in 0 until this.height) {
                if (this[x, y] != other[x, y]) {
                    return false
                }
            }
        }
        return true
    }
}
