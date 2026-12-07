/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging.state

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store
import mozilla.components.service.nimbus.messaging.Message
import mozilla.components.service.nimbus.messaging.NimbusMessagingControllerInterface
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.ConsumeMessageToShow
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.Evaluate
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageClicked
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageDismissed
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MicrosurveyAction
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.Restore
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.UpdateMessageToShow
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.UpdateMessages
import org.mozilla.fenix.components.appstate.AppState

typealias AppStoreMiddlewareContext = Store<AppState, AppAction>

class MessagingMiddleware(
    private val controller: NimbusMessagingControllerInterface,
    private val coroutineScope: CoroutineScope = CoroutineScope(Dispatchers.IO),
) : Middleware<AppState, AppAction> {

    override fun invoke(
        store: AppStoreMiddlewareContext,
        next: (AppAction) -> Unit,
        action: AppAction,
    ) {
        when (action) {
            is Restore -> {
                coroutineScope.launch {
                    val messages = controller.getMessages()
                    store.dispatch(UpdateMessages(messages))
                }
            }

            is Evaluate -> {
                val message =
                    controller.getNextMessage(
                        action.surface,
                        store.state.messaging.messages,
                        action.triggerContext,
                    )
                if (message != null) {
                    store.dispatch(UpdateMessageToShow(message))
                    onMessageDisplayed(store, message.id)
                } else {
                    store.dispatch(ConsumeMessageToShow(action.surface))
                }
            }

            is MessageClicked -> onMessageClicked(store, action.id)

            is MessageDismissed -> onMessageDismissed(store, action.id)

            is MicrosurveyAction.Shown -> onMicrosurveyShown(action.id)

            is MicrosurveyAction.OnPrivacyNoticeTapped -> onPrivacyNoticeTapped(action.id)

            is MicrosurveyAction.Dismissed -> onMicrosurveyDismissed(store, action.id)

            is MicrosurveyAction.Completed -> onMicrosurveyCompleted(store, action.id, action.answer)

            is MicrosurveyAction.SentConfirmationShown -> onMicrosurveyConfirmationShown(action.id)

            is MicrosurveyAction.Started -> onMicrosurveyStarted(action.id)

            else -> {
                // no-op
            }
        }
        next(action)
    }

    private fun onMicrosurveyCompleted(
        store: AppStoreMiddlewareContext,
        id: String,
        answer: String,
    ) {
        val message = findMessage(store, id) ?: return
        store.dispatch(UpdateMessages(removeMessage(store, id)))
        consumeMessageToShowIfNeeded(store, id)
        coroutineScope.launch {
            controller.onMicrosurveyCompleted(message, answer)
        }
    }

    private fun onMicrosurveyShown(id: String) {
        coroutineScope.launch {
            controller.onMicrosurveyShown(id)
        }
    }

    private fun onMicrosurveyDismissed(
        store: AppStoreMiddlewareContext,
        id: String,
    ) {
        val message = findMessage(store, id) ?: return
        store.dispatch(UpdateMessages(removeMessage(store, id)))
        consumeMessageToShowIfNeeded(store, id)
        coroutineScope.launch {
            controller.onMicrosurveyDismissed(message)
        }
    }

    private fun onMicrosurveyConfirmationShown(id: String) {
        coroutineScope.launch {
            controller.onMicrosurveySentConfirmationShown(id)
        }
    }

    private fun onPrivacyNoticeTapped(id: String) {
        coroutineScope.launch {
            controller.onMicrosurveyPrivacyNoticeTapped(id)
        }
    }

    private fun onMessageDisplayed(
        store: AppStoreMiddlewareContext,
        id: String,
    ) {
        val oldMessage = findMessage(store, id) ?: return
        coroutineScope.launch {
            val newMessage = controller.onMessageDisplayed(oldMessage)
            val newMessages =
                if (!newMessage.isExpired) {
                    updateMessage(store, oldMessage, newMessage)
                } else {
                    removeMessage(store, id)
                }
            store.dispatch(UpdateMessages(newMessages))
        }
    }

    private fun onMessageDismissed(
        store: AppStoreMiddlewareContext,
        id: String,
    ) {
        val message = findMessage(store, id) ?: return
        store.dispatch(UpdateMessages(removeMessage(store, id)))
        consumeMessageToShowIfNeeded(store, id)
        coroutineScope.launch {
            controller.onMessageDismissed(message)
        }
    }

    private fun onMessageClicked(
        store: AppStoreMiddlewareContext,
        id: String,
    ) {
        val message = findMessage(store, id) ?: return
        // Update Nimbus storage.
        coroutineScope.launch {
            controller.onMessageClicked(message)
        }
        // Update app state.
        store.dispatch(UpdateMessages(removeMessage(store, id)))
        consumeMessageToShowIfNeeded(store, id)
    }

    private fun onMicrosurveyStarted(id: String) {
        coroutineScope.launch {
            controller.onMicrosurveyStarted(id)
        }
    }

    private fun findMessage(
        store: AppStoreMiddlewareContext,
        id: String,
    ): Message? {
        // We do not want to fall back to `messageToShow` here, but everything races: we have different
        // message objects in `messages` and `messageToShow` with potentially different display counts; and we have
        // `messages` without a specific message due to it being expired after reaching its max display count but still
        // present in `messageToShow`.  Bug 2095717 should straighten this out once and for all, but until then, fall
        // back to `messageToShow`.
        //
        // N.b. asking the Nimbus controller to find the message causes a different set of races due to I/O coroutines.
        return store.state.messaging.messages.find { it.id == id }
            ?: store.state.messaging.messageToShow.values.find { it.id == id }
    }

    private fun consumeMessageToShowIfNeeded(
        store: AppStoreMiddlewareContext,
        id: String,
    ) {
        store.state.messaging.messageToShow.forEach { (surface, message) ->
            if (message.id == id) {
                store.dispatch(ConsumeMessageToShow(surface))
            }
        }
    }

    private fun removeMessage(
        store: AppStoreMiddlewareContext,
        id: String,
    ): List<Message> {
        return store.state.messaging.messages.filter { it.id != id }
    }

    private fun updateMessage(
        store: AppStoreMiddlewareContext,
        oldMessage: Message,
        updatedMessage: Message,
    ): List<Message> {
        val actualMessageToShow = store.state.messaging.messageToShow[updatedMessage.surface]

        if (actualMessageToShow?.id == oldMessage.id) {
            store.dispatch(UpdateMessageToShow(updatedMessage))
        }
        val oldMessageIndex = store.state.messaging.messages.indexOfFirst { it.id == updatedMessage.id }

        return if (oldMessageIndex != -1) {
            val newList = store.state.messaging.messages.toMutableList()
            newList[oldMessageIndex] = updatedMessage
            newList
        } else {
            // No need to update the message, it was removed. This is due to a race condition, see:
            // https://bugzilla.mozilla.org/show_bug.cgi?id=1897485
            store.state.messaging.messages
        }
    }
}
