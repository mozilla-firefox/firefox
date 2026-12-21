/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.keyboardshortcut

import android.view.KeyEvent
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.distinctUntilChangedBy
import kotlinx.coroutines.flow.mapNotNull
import mozilla.components.browser.state.action.ContentAction
import mozilla.components.browser.state.selector.findTabOrCustomTabOrSelectedTab
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.concept.engine.EngineSession.LoadUrlFlags
import mozilla.components.feature.session.SessionUseCases
import mozilla.components.lib.state.ext.flowScoped
import mozilla.components.support.base.feature.LifecycleAwareFeature

/**
 * Feature implementation to handle keyboard shortcut for browsers.
 *
 * The supported shortcuts match the ones of Firefox for desktop:
 *
 * - Ctrl+[: Go back
 * - Ctrl+]: Go forward
 * - Ctrl+R: Reload
 * - Ctrl+Shift+R: Reload, bypassing the cache
 * - Ctrl+.: Stop loading
 */
class KeyboardShortcutFeature(
    private val store: BrowserStore,
    private val sessionUseCases: SessionUseCases,
    private val tabId: String? = null,
    private val mainDispatcher: CoroutineDispatcher = Dispatchers.Main,
) : LifecycleAwareFeature {
    private var scope: CoroutineScope? = null

    override fun start() {
        scope =
            store.flowScoped(dispatcher = mainDispatcher) { flow ->
                flow
                    .mapNotNull { state -> state.findTabOrCustomTabOrSelectedTab(tabId) }
                    .distinctUntilChangedBy { it.content.unhandledKeyEvent }
                    .collect { tab ->
                        val event = tab.content.unhandledKeyEvent ?: return@collect
                        onUnhandledKeyEvent(tab.id, event)
                        store.dispatch(ContentAction.ConsumeUnhandledKeyEventAction(tab.id))
                    }
            }
    }

    override fun stop() {
        scope?.cancel()
    }

    private fun onUnhandledKeyEvent(tabId: String, event: KeyEvent) {
        if (event.getAction() != KeyEvent.ACTION_DOWN || event.getRepeatCount() != 0) {
            return
        }
        if (!event.isCtrlPressed() || event.isAltPressed()) {
            return
        }

        val keyCode = event.getKeyCode()
        if (keyCode == KeyEvent.KEYCODE_R) {
            doReload(
                tabId,
                if (event.isShiftPressed()) {
                    LoadUrlFlags.select(LoadUrlFlags.BYPASS_CACHE)
                } else {
                    LoadUrlFlags.none()
                },
            )
        } else if (!event.isShiftPressed()) {
            when (keyCode) {
                KeyEvent.KEYCODE_LEFT_BRACKET -> doGoBack(tabId)
                KeyEvent.KEYCODE_RIGHT_BRACKET -> doGoForward(tabId)
                KeyEvent.KEYCODE_PERIOD -> doStop(tabId)
            }
        }
    }

    private fun doGoBack(tabId: String) {
        sessionUseCases.goBack(tabId)
    }

    private fun doGoForward(tabId: String) {
        sessionUseCases.goForward(tabId)
    }

    private fun doReload(tabId: String, flags: LoadUrlFlags) {
        sessionUseCases.reload(tabId, flags)
    }

    private fun doStop(tabId: String) {
        sessionUseCases.stopLoading(tabId)
    }
}
