/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.favicon

import android.app.Application
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp

/**
 * Abstraction for providing the [FaviconLoader] used by [Favicon]. The [Application] of an app displaying a [Favicon]
 * implements this interface.
 */
interface FaviconProvider {
    /** Returns the [FaviconLoader] used to load favicons. */
    fun provideFaviconLoader(): FaviconLoader
}

private object DefaultFaviconLoader : FaviconLoader {
    @Composable
    override fun LoadableFavicon(
        url: String,
        imageUrl: String?,
        size: Dp,
        isPrivate: Boolean,
        placeholder: @Composable () -> Unit,
        content: @Composable (painter: Painter) -> Unit,
    ) {
        placeholder()
    }
}

@Composable
internal fun getFaviconLoader(): FaviconLoader =
    (LocalContext.current.applicationContext as? FaviconProvider)?.provideFaviconLoader() ?: DefaultFaviconLoader
