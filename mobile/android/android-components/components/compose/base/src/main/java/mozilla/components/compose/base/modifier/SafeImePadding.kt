/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.modifier

import android.os.Build.VERSION.SDK_INT
import android.os.Build.VERSION_CODES
import androidx.compose.foundation.layout.imePadding
import androidx.compose.ui.Modifier

/**
 * Pads for the keyboard (IME) only on Android 13 and above, where it is exactly [imePadding]. The keyboard insets are
 * not reliable on lower Android versions, where using them can leave a blank space above the keyboard. Nothing is added
 * there, so the window has to use `adjustResize` to keep the content above the keyboard.
 */
fun Modifier.safeImePadding(): Modifier = thenConditional(Modifier.imePadding()) { SDK_INT >= VERSION_CODES.TIRAMISU }
