/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.browser.state.reducer

import mozilla.components.browser.state.action.PictureInPictureAction
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.state.PictureInPictureSession
import mozilla.components.browser.state.state.PictureInPictureWindowState

internal object PictureInPictureStateReducer {
    fun reduce(state: BrowserState, action: PictureInPictureAction): BrowserState =
        when (action) {
            is PictureInPictureAction.RequestAction ->
                state.copyWithPictureInPictureWindow { window -> window.copy(requestedTabId = action.tabId) }
            is PictureInPictureAction.ConsumeRequestAction ->
                state.copyWithPictureInPictureWindow { window ->
                    window.copy(requestedTabId = window.requestedTabId.takeUnless { it == action.tabId })
                }
            is PictureInPictureAction.EnterAction ->
                state.copyWithPictureInPictureWindow { window ->
                    window.copy(
                        session = PictureInPictureSession(action.tabId, action.engineSession, action.videoDetails)
                    )
                }
            is PictureInPictureAction.UpdateDetailsAction ->
                state.copyWithPictureInPictureWindow { window ->
                    val session = window.session
                    if (session?.tabId != action.tabId) {
                        window
                    } else {
                        window.copy(session = session.copy(videoDetails = action.videoDetails))
                    }
                }
            is PictureInPictureAction.ExitAction ->
                state.copyWithPictureInPictureWindow { window ->
                    window.copy(session = window.session?.takeUnless { it.tabId == action.tabId })
                }
            is PictureInPictureAction.CloseWindowAction ->
                state.copyWithPictureInPictureWindow { PictureInPictureWindowState() }
            is PictureInPictureAction.UpdateAvailabilityAction ->
                state.updateTabOrCustomTabState(action.tabId) { tab ->
                    tab.createCopy(content = tab.content.copy(pictureInPictureAvailable = action.available))
                }
        }

    private inline fun BrowserState.copyWithPictureInPictureWindow(
        crossinline update: (PictureInPictureWindowState) -> PictureInPictureWindowState
    ): BrowserState = copy(pictureInPictureWindow = update(pictureInPictureWindow))
}
