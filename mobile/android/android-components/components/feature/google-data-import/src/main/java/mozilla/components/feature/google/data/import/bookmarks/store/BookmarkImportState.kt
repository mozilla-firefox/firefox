/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.google.data.import.bookmarks.store

import mozilla.components.concept.engine.EngineSession
import mozilla.components.lib.state.State

/**
 * State stored by the feature to drive UI and decisions.
 *
 * @param engineSession The host of the web flow.
 * @param tabId The tab id of the host of the web flow.
 */
data class BookmarkImportState(
    val engineSession: EngineSession? = null,
    val tabId: String? = null,
) : State
