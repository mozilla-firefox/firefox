/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.menu.middleware

import mozilla.components.compose.menu.store.MenuMoveMethod

/** The name of this [MenuMoveMethod] in telemetry. */
internal fun MenuMoveMethod.telemetryName(): String =
    when (this) {
        MenuMoveMethod.DRAG -> "drag"
        MenuMoveMethod.ACTIONS_SHEET -> "bottom_sheet"
        MenuMoveMethod.ACCESSIBILITY_ACTION -> "accessibility_action"
    }
