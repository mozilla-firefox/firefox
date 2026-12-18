/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.engine

import android.content.Context
import org.mozilla.focus.GleanMetrics.TrackingProtection
import org.mozilla.focus.components.EngineProvider
import org.mozilla.focus.ext.components

/** Updates the engine whenever the user changes settings. */
class EngineSharedPreferencesListener(private val context: Context) {

    internal fun updateTrackingProtectionPolicy(
        source: String? = null,
        tracker: String? = null,
        isEnabled: Boolean = false,
        newCookieValue: String? = null,
    ) {
        val policy = EngineProvider.createTrackingProtectionPolicy(context, newCookieValue = newCookieValue)
        val components = context.components

        components.engineDefaultSettings.trackingProtectionPolicy = policy
        components.settingsUseCases.updateTrackingProtection(policy)

        if (source != null && tracker != null) {
            TrackingProtection.trackerSettingChanged.record(
                TrackingProtection.TrackerSettingChangedExtra(
                    sourceOfChange = source,
                    trackerChanged = tracker,
                    isEnabled = isEnabled,
                )
            )
        }
        components.sessionUseCases.reload()
    }

    internal fun updateSafeBrowsingPolicy(newValue: Boolean) {
        EngineProvider.setupSafeBrowsing(context.components.engine, newValue)
        context.components.sessionUseCases.reload()
    }

    internal fun updateJavaScriptSetting(newValue: Boolean) {
        val components = context.components

        components.engineDefaultSettings.javascriptEnabled = !newValue
        components.engine.settings.javascriptEnabled = !newValue
        components.sessionUseCases.reload()
    }

    internal fun updateWebFontsBlocking(newValue: Boolean) {
        val components = context.components

        components.engineDefaultSettings.webFontsEnabled = !newValue
        components.engine.settings.webFontsEnabled = !newValue
        components.sessionUseCases.reload()
    }

    /** Source of the setting change. */
    enum class ChangeSource(val source: String) {
        SETTINGS("Settings"),
        PANEL("Panel"),
    }

    /** The type of tracker being changed. */
    enum class TrackerChanged(val tracker: String) {
        ADVERTISING("Advertising"),
        ANALYTICS("Analytics"),
        SOCIAL("Social"),
        CONTENT("Content"),
    }
}
