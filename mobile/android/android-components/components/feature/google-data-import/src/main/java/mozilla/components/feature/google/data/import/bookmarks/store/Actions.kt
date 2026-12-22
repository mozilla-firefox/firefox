/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.google.data.import.bookmarks.store

import mozilla.components.concept.engine.EngineSession
import mozilla.components.lib.state.Action

/** Actions relating to the AutofillSettings screen */
sealed class BookmarkImportAction : Action

/** A signal to initialize the feature */
internal data object Initialize : BookmarkImportAction()

/** Reports that a host for the web flow has been created */
internal data class TabCreated(val session: EngineSession, val tabId: String) : BookmarkImportAction()
