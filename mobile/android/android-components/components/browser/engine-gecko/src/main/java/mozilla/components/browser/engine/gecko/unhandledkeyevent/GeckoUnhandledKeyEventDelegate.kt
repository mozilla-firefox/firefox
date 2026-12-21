/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.browser.engine.gecko.unhandledkeyevent

import android.view.KeyEvent
import mozilla.components.browser.engine.gecko.GeckoEngineSession
import org.mozilla.geckoview.GeckoSession

/** A [GeckoSession.UnhandledKeyEventDelegate] that notifies the [GeckoEngineSession] of unhandled key events. */
class GeckoUnhandledKeyEventDelegate(private val engineSession: GeckoEngineSession) :
    GeckoSession.UnhandledKeyEventDelegate {
    override fun willNotifyOfUnhandledKeyEvent(
        session: GeckoSession,
        event: KeyEvent,
    ): Boolean {
        // Returning true asks GeckoView to call onUnhandledKeyEvent if the web content doesn't
        // consume this event (e.g. by calling preventDefault()). Only the initial key press is
        // of interest; key up and auto-repeated key down events are ignored.
        if (event.getAction() != KeyEvent.ACTION_DOWN || event.getRepeatCount() != 0) {
            return false
        }
        return when (event.getKeyCode()) {
            // Ctrl+[ (back), Ctrl+] (forward) and Ctrl+. (stop).
            KeyEvent.KEYCODE_LEFT_BRACKET,
            KeyEvent.KEYCODE_RIGHT_BRACKET,
            KeyEvent.KEYCODE_PERIOD -> event.isOnlyCtrlPressed()
            // Ctrl+R (reload) and Ctrl+Shift+R (reload bypassing the cache).
            KeyEvent.KEYCODE_R -> event.isOnlyCtrlOrCtrlShiftPressed()
            else -> false
        }
    }

    override fun onUnhandledKeyEvent(
        session: GeckoSession,
        event: KeyEvent,
    ) {
        engineSession.notifyObservers {
            onUnhandledKeyEvent(event)
        }
    }
}

/** Returns true when CTRL meta key is pressed and ensures that no other meta keys are pressed. */
fun KeyEvent.isOnlyCtrlPressed(): Boolean {
    val metaState =
        KeyEvent.normalizeMetaState(this.getMetaState()) and
            (KeyEvent.META_CTRL_ON or KeyEvent.META_ALT_ON or KeyEvent.META_SHIFT_ON)
    return metaState == KeyEvent.META_CTRL_ON
}

/** Returns true when CTRL and SHIFT meta key are pressed and ensures that no other meta keys are pressed. */
fun KeyEvent.isOnlyCtrlOrCtrlShiftPressed(): Boolean {
    val metaState =
        KeyEvent.normalizeMetaState(this.getMetaState()) and
            (KeyEvent.META_CTRL_ON or KeyEvent.META_ALT_ON or KeyEvent.META_SHIFT_ON)
    return metaState == KeyEvent.META_CTRL_ON || metaState == (KeyEvent.META_CTRL_ON or KeyEvent.META_SHIFT_ON)
}
