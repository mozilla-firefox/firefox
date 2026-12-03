/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.browser.applinks

import org.mozilla.fenix.nimbus.FxNimbus
import org.mozilla.fenix.utils.Settings

/** Feature helper gating browser-first handling. */
interface BrowserFirstFeatureHelper {
    /** Whether browser-first handling is enabled. */
    val enabled: Boolean
}

/** The default implementation of [BrowserFirstFeatureHelper]. */
data object DefaultBrowserFirstFeatureHelper : BrowserFirstFeatureHelper {
    override val enabled: Boolean
        get() = FxNimbus.features.browserFirst.value().enabled
}

/**
 * Whether browser-first handling is active, via the Nimbus feature or the secret setting.
 *
 * @param settings The [Settings] holding the secret setting override.
 * @param featureHelper Gates the Nimbus feature.
 */
fun isBrowserFirstFeatureEnabled(
    settings: Settings,
    featureHelper: BrowserFirstFeatureHelper = DefaultBrowserFirstFeatureHelper,
): Boolean = featureHelper.enabled || settings.openLinksInVideoSharingFeatureEnabled
