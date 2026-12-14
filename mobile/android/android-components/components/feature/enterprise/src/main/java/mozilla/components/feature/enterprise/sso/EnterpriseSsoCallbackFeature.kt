/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import androidx.annotation.VisibleForTesting
import mozilla.components.concept.engine.EngineSession
import mozilla.components.concept.engine.webextension.MessageHandler
import mozilla.components.concept.engine.webextension.Port
import mozilla.components.concept.engine.webextension.WebExtensionRuntime
import mozilla.components.support.base.log.logger.Logger
import mozilla.components.support.webextensions.BuiltInWebExtensionController

/**
 * Reads the one-time token from the console SSO callback page and gives it to [useCases].
 *
 * A built-in web extension does the work of the desktop `FeltWindowChild` JSWindowActor. Its content script reads the
 * `#token_data` element of `<console>/sso/callback` pages and sends the text through native messaging. The use cases
 * accept the data only if the sender URL is the callback page of the console.
 *
 * @param runtime the runtime to install the extension in.
 * @param useCases receives the callback data.
 */
class EnterpriseSsoCallbackFeature(
    private val runtime: WebExtensionRuntime,
    private val useCases: EnterpriseSsoUseCases,
) {
    private val logger = Logger("EnterpriseSso")

    @VisibleForTesting
    internal var extensionController = BuiltInWebExtensionController(EXTENSION_ID, EXTENSION_URL, MESSAGING_ID)

    /** Installs the built-in extension. It is safe to call this more than one time. */
    fun install(onSuccess: () -> Unit = {}, onError: (Throwable) -> Unit = {}) {
        extensionController.install(runtime, onSuccess = { onSuccess() }, onError = onError)
    }

    /**
     * Listens for the callback page in [engineSession]. Use a session that only shows the SSO flow. Only one session
     * can be attached at a time; a new call replaces the previous session.
     */
    fun attach(engineSession: EngineSession) {
        extensionController.registerContentMessageHandler(engineSession, CallbackMessageHandler())
    }

    private inner class CallbackMessageHandler : MessageHandler {
        override fun onPortMessage(message: Any, port: Port) {
            val payload = parseMessage(message)
            if (payload?.type != MESSAGE_TYPE_TOKEN_DATA) {
                logger.warn("Unexpected message from the SSO callback script")
                return
            }
            useCases.onCallbackPage(port.senderUrl(), payload.data)
        }
    }

    @VisibleForTesting
    internal companion object {
        const val EXTENSION_ID = "enterprise-sso@mozac.org"
        const val EXTENSION_URL = "resource://android/assets/extensions/enterprise-sso/"
        const val MESSAGING_ID = "mozacEnterpriseSso"
        const val MESSAGE_TYPE_TOKEN_DATA = "token_data"

        /**
         * Parses a message from the content script. GeckoView gives the message as a JSON object, and the string form
         * of that object is the JSON text. Returns null if the message is not a valid [CallbackMessage].
         */
        fun parseMessage(message: Any): CallbackMessage? =
            try {
                consoleJson.decodeFromString<CallbackMessage>(message.toString())
            } catch (_: IllegalArgumentException) {
                null
            }
    }
}
