/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.favicon

import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.ui.icons.R as iconsR

private val FAVICON_ROUNDED_CORNER_SHAPE = RoundedCornerShape(2.dp)

/**
 * Load and display the favicon of a particular website using the [FaviconLoader] of the application's
 * [FaviconProvider]. A placeholder is displayed while the favicon loads, or if the application doesn't implement
 * [FaviconProvider].
 *
 * @param url Website URL for which the favicon will be shown.
 * @param modifier [Modifier] to be applied to the layout.
 * @param size [Dp] height and width of the image to be loaded.
 * @param isPrivate Whether or not a private request should be used to download the favicon.
 * @param imageUrl Optional URL of the image to load as the favicon.
 * @param shape The shape used to clip the favicon. Defaults to a slightly rounded rectangle. Use [CircleShape] for a
 *   round image.
 */
@Composable
fun Favicon(
    url: String,
    modifier: Modifier = Modifier,
    size: Dp = AcornTheme.layout.size.static300,
    isPrivate: Boolean = false,
    imageUrl: String? = null,
    shape: Shape = FAVICON_ROUNDED_CORNER_SHAPE,
) =
    with(getFaviconLoader()) {
        LoadableFavicon(
            url = url,
            imageUrl = imageUrl,
            size = size,
            isPrivate = isPrivate,
            placeholder = {
                FaviconPlaceholder(
                    size = size,
                    modifier = modifier,
                    shape = shape,
                )
            },
            content = { painter ->
                Image(
                    painter = painter,
                    contentDescription = null,
                    modifier = modifier.size(size).clip(shape),
                    contentScale = ContentScale.Crop,
                )
            },
        )
    }

/**
 * The favicon of a particular website that has an offline, non-fetched image.
 *
 * @param imageResource ID of a drawable resource to be shown.
 * @param size [Dp] height and width of the image to be displayed.
 * @param modifier [Modifier] to be applied to the layout.
 * @param shape The shape used to clip the favicon. Defaults to a slightly rounded rectangle. Use [CircleShape] for a
 *   round image.
 */
@Composable
fun Favicon(
    @DrawableRes imageResource: Int,
    size: Dp,
    modifier: Modifier = Modifier,
    shape: Shape = FAVICON_ROUNDED_CORNER_SHAPE,
) {
    Image(
        painter = painterResource(id = imageResource),
        contentDescription = null,
        modifier = modifier.size(size).clip(shape),
        contentScale = ContentScale.Crop,
    )
}

/**
 * Placeholder used while the Favicon image is loading.
 *
 * @param size [Dp] height and width of the image.
 * @param modifier [Modifier] allowing to control among others the dimensions and shape of the image.
 * @param shape The shape to clip the placeholder to.
 */
@Composable
private fun FaviconPlaceholder(
    size: Dp,
    modifier: Modifier = Modifier,
    shape: Shape,
) {
    Box(
        modifier = modifier.size(size).clip(shape).background(color = MaterialTheme.colorScheme.surfaceContainerHighest)
    )
}

@PreviewLightDark
@Composable
private fun FaviconPreview() {
    AcornTheme {
        Surface {
            Favicon(
                url = "www.mozilla.com",
                size = 64.dp,
            )
        }
    }
}

@PreviewLightDark
@Composable
private fun FaviconImageResourcePreview() {
    AcornTheme {
        Surface {
            Favicon(
                imageResource = iconsR.drawable.mozac_ic_globe_24,
                size = 64.dp,
            )
        }
    }
}
