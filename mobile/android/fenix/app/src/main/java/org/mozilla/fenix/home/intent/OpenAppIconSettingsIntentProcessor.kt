/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.intent

import android.content.Intent
import androidx.navigation.NavController
import org.mozilla.fenix.HomeActivity
import org.mozilla.fenix.NavGraphDirections
import org.mozilla.fenix.ext.nav
import org.mozilla.fenix.utils.Settings

/** When the app icon shortcut is tapped, Fenix should open to the app icon selection screen. */
class OpenAppIconSettingsIntentProcessor : HomeIntentProcessor {

    override fun process(intent: Intent, navController: NavController, out: Intent, settings: Settings): Boolean {
        return if (intent.extras?.getBoolean(HomeActivity.OPEN_APP_ICON_SETTINGS) == true) {
            out.removeExtra(HomeActivity.OPEN_APP_ICON_SETTINGS)
            navController.nav(null, NavGraphDirections.actionGlobalAppIconSelectionFragment())
            true
        } else {
            false
        }
    }
}
