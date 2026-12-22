/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.google.data.import.bookmarks.store

/**
 * Reducer for [BookmarkImportStore].
 *
 * @param state The current [BookmarkImportState].
 * @param action The [BookmarkImportAction] to process.
 * @return The resulting [BookmarkImportState] after applying the action.
 */
fun bookmarkImportReducer(
    state: BookmarkImportState,
    action: BookmarkImportAction,
): BookmarkImportState =
    when (action) {
        is TabCreated -> state.copy(engineSession = action.session, tabId = action.tabId)
        is Initialize -> state
    }
