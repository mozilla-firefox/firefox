/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import mozilla.components.support.base.log.logger.Logger
import org.mozilla.fenix.FenixApplication
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.ConsumeMessageToShow
import org.mozilla.fenix.ext.components

private val LOGGER = Logger("QAMessagingSystemReceiver")

/**
 * Testing receiver to control the Messaging System on demand via adb. These actions mirror the `nimbus-cli` actions of
 * the same names.
 *
 * Usage:
 * ```
 *   # Reset the state of the messages, so that every message can be shown again.
 *   adb shell am broadcast -a org.mozilla.fenix.MESSAGING_RESET_APP \
 *       -p org.mozilla.fenix
 *
 *   # Log the messages and the messages to show, and read them from the log.
 *   adb shell am broadcast -a org.mozilla.fenix.MESSAGING_LOG_STATE \
 *       -p org.mozilla.fenix
 *   adb logcat -s QAMessagingSystemReceiver
 * ```
 *
 * `-p org.mozilla.fenix` is the package name, so adjust that value for release/nightly/debug.
 */
class QAMessagingSystemReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            ACTION_MESSAGING_RESET_APP -> resetApp(context)
            ACTION_MESSAGING_LOG_STATE ->
                logMessagingState(context.applicationContext.components.appStore.state.messaging)
        }
    }

    @Suppress("TooGenericExceptionCaught")
    private fun resetApp(context: Context) {
        LOGGER.info("Resetting the Messaging System state via debug trigger")

        val components = context.applicationContext.components
        val messagingNimbusObserver = (context.applicationContext as FenixApplication).messagingNimbusObserver
        val pendingResult = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                resetMessagingState(
                    appStore = components.appStore,
                    clearMetadata = components.nimbus::clearMessagingMetadata,
                    restore = { messagingNimbusObserver.restore(source = MessagingNimbusObserver.SOURCE_QA) },
                )
                LOGGER.info("Reset the Messaging System state")
            } catch (e: Exception) {
                LOGGER.warn("Failed to reset the Messaging System state", e)
            } finally {
                pendingResult.finish()
            }
        }
    }

    companion object {
        const val ACTION_MESSAGING_RESET_APP = "org.mozilla.fenix.MESSAGING_RESET_APP"
        const val ACTION_MESSAGING_LOG_STATE = "org.mozilla.fenix.MESSAGING_LOG_STATE"
    }
}

/**
 * Removes the metadata of all messages, removes the messages to show, and restores the messages, so that they are
 * loaded again without their metadata.
 */
internal suspend fun resetMessagingState(appStore: AppStore, clearMetadata: () -> Unit, restore: suspend () -> Unit) {
    clearMetadata()
    appStore.state.messaging.messageToShow.keys.forEach { surface -> appStore.dispatch(ConsumeMessageToShow(surface)) }
    restore()
}

/** Logs each message of [state], and each message to show of [state] with its surface, one line per message. */
internal fun logMessagingState(state: MessagingState, log: (String) -> Unit = LOGGER::info) {
    log("messages: ${state.messages.size}")
    state.messages.forEach { log("message: $it") }
    log("messagesToShow: ${state.messageToShow.size}")
    state.messageToShow.forEach { (surface, message) -> log("messageToShow[$surface]: $message") }
}
