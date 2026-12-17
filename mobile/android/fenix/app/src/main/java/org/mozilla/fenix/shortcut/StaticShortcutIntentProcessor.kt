/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.shortcut

import android.content.Intent
import android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK
import android.content.Intent.FLAG_ACTIVITY_NEW_TASK
import mozilla.components.feature.intent.processing.IntentProcessor
import mozilla.components.support.utils.SafeIntent

/**
 * Intent processor for a static launcher shortcut declared in shortcuts.xml. It marks matching intents with a boolean
 * extra so that a [org.mozilla.fenix.home.intent.HomeIntentProcessor] can open the right screen.
 *
 * @param action The intent action of the shortcut.
 * @param extraKey The key of the boolean extra to add to the intent.
 * @param recordTelemetry Records the telemetry event for a tap on the shortcut.
 */
class StaticShortcutIntentProcessor(
    private val action: String,
    private val extraKey: String,
    private val recordTelemetry: () -> Unit = {},
) : IntentProcessor {

    override fun process(intent: Intent): Boolean {
        if (SafeIntent(intent).action != action) {
            return false
        }

        recordTelemetry()
        intent.putExtra(extraKey, true)
        intent.flags = intent.flags or FLAG_ACTIVITY_NEW_TASK or FLAG_ACTIVITY_CLEAR_TASK
        return true
    }

    companion object {
        const val ACTION_OPEN_PASSWORD_MANAGER = "org.mozilla.fenix.OPEN_PASSWORD_MANAGER"
        const val ACTION_OPEN_APP_ICON_SETTINGS = "org.mozilla.fenix.OPEN_APP_ICON_SETTINGS"
    }
}
