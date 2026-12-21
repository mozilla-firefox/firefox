/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.ext

import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Context
import android.view.accessibility.AccessibilityManager
import java.text.DateFormat
import mozilla.components.support.utils.ext.packageManagerCompatHelper
import org.mozilla.focus.Components
import org.mozilla.focus.FocusApplication
import org.mozilla.focus.utils.Settings
import org.mozilla.gecko.util.HardwareUtils

/** Get the FocusApplication object from a context. */
val Context.application: FocusApplication
    get() = applicationContext as FocusApplication

/** Get the components of this application. */
val Context.components: Components
    get() = application.components

/** Get the settings of this application. */
val Context.settings: Settings
    get() = application.components.settings

/** System's [AccessibilityManager]. */
val Context.accessibilityManager: AccessibilityManager
    get() = getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager

/** Get the app install date. */
val Context.installedDate: String
    get() {
        val installTime = this.packageManagerCompatHelper.getPackageInfoCompat(packageName, 0).firstInstallTime
        return DateFormat.getDateInstance().format(installTime)
    }

/** Checks if the current device is a tablet. */
fun Context.isTablet(): Boolean = HardwareUtils.isTablet(this)

/**
 * Checks if accessibility features are enabled on the device.
 *
 * This function determines if either touch exploration (TalkBack/VoiceOver) is enabled or if any accessibility service
 * is running that has the capability to perform gestures.
 */
fun Context.isAccessibilityEnabled(): Boolean {
    return accessibilityManager.isTouchExplorationEnabled ||
        accessibilityManager.getEnabledAccessibilityServiceList(0).any {
            it.capabilities.and(AccessibilityServiceInfo.CAPABILITY_CAN_PERFORM_GESTURES) == 1
        }
}
