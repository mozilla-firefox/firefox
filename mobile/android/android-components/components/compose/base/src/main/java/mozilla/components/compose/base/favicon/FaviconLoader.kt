/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.favicon

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.unit.Dp

/** Abstraction for loading the favicons displayed by [Favicon]. */
interface FaviconLoader {
    /**
     * Loads the favicon of a website and displays it with [content]. Otherwise, shows [placeholder] while it is loading
     * or if no favicon is available.
     *
     * @param url The URL of the website an icon should be loaded for.
     * @param imageUrl Optional URL of the image to load as the favicon.
     * @param size The [Dp] size of the icon that should be loaded.
     * @param isPrivate Whether a private request should be used to download the favicon.
     * @param placeholder The Composable content block displayed while the favicon is loading or if no favicon is
     *   available.
     * @param content The Composable content block to render the icon.
     */
    @Composable
    fun LoadableFavicon(
        url: String,
        imageUrl: String?,
        size: Dp,
        isPrivate: Boolean,
        placeholder: @Composable () -> Unit,
        content: @Composable (painter: Painter) -> Unit,
    )
}
