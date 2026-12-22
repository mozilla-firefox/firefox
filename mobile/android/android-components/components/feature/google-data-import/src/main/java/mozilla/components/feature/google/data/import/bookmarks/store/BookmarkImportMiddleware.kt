/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.google.data.import.bookmarks.store

import mozilla.components.browser.state.action.CustomTabListAction
import mozilla.components.browser.state.action.EngineAction
import mozilla.components.browser.state.state.SessionState
import mozilla.components.browser.state.state.createCustomTab
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.concept.engine.Engine
import mozilla.components.feature.google.data.import.bookmarks.BookmarkImportFeature.Companion.EXTENSION_TARGET_URL
import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store

/**
 * [Middleware] responsible for handling side effects of [BookmarkImportAction] actions.
 *
 * @param engine the [Engine] for updating the relevant setting.
 * @param browserStore the [BrowserStore] instance.
 */
class BookmarkImportMiddleware(
    val engine: Engine,
    val browserStore: BrowserStore,
) : Middleware<BookmarkImportState, BookmarkImportAction> {
    override fun invoke(
        store: Store<BookmarkImportState, BookmarkImportAction>,
        next: (BookmarkImportAction) -> Unit,
        action: BookmarkImportAction,
    ) {
        next(action)

        when (action) {
            is Initialize -> openTab(store)
            is TabCreated -> {
                // no-op
            }
        }
    }

    private fun openTab(store: Store<BookmarkImportState, BookmarkImportAction>) {
        val session = engine.createSession()
        val tab = createCustomTab(url = EXTENSION_TARGET_URL, source = SessionState.Source.Internal.CustomTab)

        browserStore.dispatch(CustomTabListAction.AddCustomTabAction(tab))
        browserStore.dispatch(
            EngineAction.LinkEngineSessionAction(
                tab.id,
                session,
                // loading will be driven by the extension, when and if it is successfully installed
                skipLoading = true,
            )
        )

        store.dispatch(TabCreated(session, tab.id))
    }
}
