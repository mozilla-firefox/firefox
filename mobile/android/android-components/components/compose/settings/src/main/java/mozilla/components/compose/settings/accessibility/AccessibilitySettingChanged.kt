/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.settings.accessibility

/**
 * Listener for changes that the user makes in [AccessibilitySettings]. Each function is called after the new value is
 * applied to the engine.
 */
interface AccessibilitySettingChanged {
    /** Called with the new value after automatic font sizing is switched on or off. */
    fun onAutoSizeChanged(enabled: Boolean)

    /** Called with the new font size factor, where 1 is 100%. */
    fun onFontSizeFactorChanged(factor: Float)

    /** Called with the new value after forced zoom is switched on or off. */
    fun onForceZoomChanged(enabled: Boolean)
}
