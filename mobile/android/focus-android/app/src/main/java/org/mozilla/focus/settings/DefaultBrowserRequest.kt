/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import android.app.Activity
import android.app.role.RoleManager
import android.os.Build
import mozilla.components.support.utils.Browsers
import mozilla.components.support.utils.BuildManufacturerChecker
import mozilla.components.support.utils.ext.navigateToDefaultBrowserAppsSettings
import org.mozilla.focus.GleanMetrics.SetDefaultBrowser

internal const val REQUEST_CODE_BROWSER_ROLE = 1

/**
 * Asks the user to make this app the default browser, either through the browser role dialog (Android 10+) or by
 * opening the system default apps settings, and records the matching telemetry.
 *
 * @param activity The [Activity] used to start the role request or the settings screen.
 */
fun requestDefaultBrowser(activity: Activity) {
    val isDefault = Browsers.isDefaultBrowser(activity)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        activity.getSystemService(RoleManager::class.java).also {
            if (it.isRoleAvailable(RoleManager.ROLE_BROWSER) && !it.isRoleHeld(RoleManager.ROLE_BROWSER)) {
                activity.startActivityForResult(
                    it.createRequestRoleIntent(RoleManager.ROLE_BROWSER),
                    REQUEST_CODE_BROWSER_ROLE,
                )
                SetDefaultBrowser.fromAppSettings.record(SetDefaultBrowser.FromAppSettingsExtra(isDefault))
            } else {
                activity.navigateToDefaultBrowserAppsSettings(BuildManufacturerChecker())
                SetDefaultBrowser.fromOsSettings.record(SetDefaultBrowser.FromOsSettingsExtra(isDefault))
            }
        }
    } else {
        activity.navigateToDefaultBrowserAppsSettings(BuildManufacturerChecker())
        SetDefaultBrowser.fromOsSettings.record(SetDefaultBrowser.FromOsSettingsExtra(isDefault))
    }
}
