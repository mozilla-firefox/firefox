/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.translations

import mozilla.components.browser.state.state.ReaderState
import mozilla.components.browser.state.state.TranslationsBrowserState
import mozilla.components.browser.state.state.TranslationsState

/**
 * The parts of the browser and tab state that the translations flow uses. It does not keep the full tab or browser
 * state, so that stale copies of large engine session states can be garbage collected.
 *
 * @property tabId The ID of the selected tab.
 * @property translationsState The translations state of the selected tab.
 * @property readerState The reader state of the selected tab.
 * @property translationEngine The browser or global translations state.
 */
data class TranslationsFlowState(
    val tabId: String,
    val translationsState: TranslationsState,
    val readerState: ReaderState,
    val translationEngine: TranslationsBrowserState,
)
