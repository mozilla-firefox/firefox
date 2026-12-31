/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.sp

/** Text style of the titles and body texts of the site security panels. */
internal val PanelTitleTextStyle =
    TextStyle(fontSize = 14.sp, platformStyle = PlatformTextStyle(includeFontPadding = true))

/** Text style of the labels and captions of the site security panels. */
internal val PanelSubtitleTextStyle =
    TextStyle(fontSize = 12.sp, platformStyle = PlatformTextStyle(includeFontPadding = true))
