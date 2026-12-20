/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.tooling.detekt.acorn

import org.jetbrains.kotlin.psi.KtValueArgument

private val namedParameterRegex = "^[a-zA-Z0-9]+ =".toRegex()
private val dpRegex = ".[d,D]p$".toRegex()

/** Dp values that are allowed to be hardcoded instead of using an Acorn spacing token. */
internal val defaultAllowedDpValues = listOf("0", "0f", "1", "1f", "2", "2f")

/**
 * Returns the hardcoded Dp value of this argument without its unit, such as `16` for `16.dp`, or null if the argument
 * isn't a Dp value.
 */
internal fun KtValueArgument.hardcodedDpValue(): String? {
    if (!text.contains(".Dp", ignoreCase = true)) return null
    return text.replaceFirst(namedParameterRegex, "").replaceFirst(dpRegex, "").trim()
}
