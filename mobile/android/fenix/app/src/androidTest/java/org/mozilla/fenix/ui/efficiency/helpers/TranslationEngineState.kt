/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.helpers

import mozilla.components.browser.state.action.TranslationsAction
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.helpers.TestHelper.appContext

/**
 * Forces `translationEngine.isEngineSupported` to true in the BrowserStore.
 *
 * Translation entry points (the Settings "Translations" row, the toolbar Translate shortcut option) are gated on this
 * flag, which production sets from an async engine-support check that does not resolve within the test window on test
 * devices. Screens read the flag once when created, so call this before navigating to them.
 */
object TranslationEngineState {

    /** Returns whether the store now reports the engine as supported. Dispatch is synchronous. */
    fun forceSupported(): Boolean {
        val store = appContext.components.core.store
        if (store.state.translationEngine.isEngineSupported != true) {
            store.dispatch(TranslationsAction.SetEngineSupportedAction(isEngineSupported = true))
        }
        return store.state.translationEngine.isEngineSupported == true
    }
}
