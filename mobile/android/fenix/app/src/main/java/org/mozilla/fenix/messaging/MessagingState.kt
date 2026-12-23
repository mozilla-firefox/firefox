/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChangedBy
import kotlinx.coroutines.flow.map
import mozilla.components.service.nimbus.messaging.Message
import mozilla.components.service.nimbus.messaging.MessageContent
import mozilla.components.service.nimbus.messaging.MessageSurfaceId
import mozilla.components.service.nimbus.messaging.MessageSurfaceKey
import mozilla.components.service.nimbus.messaging.MessageSurfaceOptions
import mozilla.components.service.nimbus.messaging.TypedMessage
import org.mozilla.fenix.components.AppStore

/**
 * Represent all the state related to the Messaging framework.
 *
 * @property messages Indicates all the available messages.
 * @property messageToShow Indicates the message that should be shown to users, if it is null means there is not message
 *   that is eligible to be shown to users.
 */
data class MessagingState(
    val messages: List<Message> = emptyList(),
    val messageToShow: Map<MessageSurfaceId, Message> = emptyMap(),
) {
    /**
     * Returns the message to show on the message surface of [key], decoded by [MessageSurfaceKey.decoder]. Returns null
     * if there is no message to show, or if the message surface cannot show the message.
     */
    fun <O : MessageSurfaceOptions, C : MessageContent> messageToShow(
        key: MessageSurfaceKey<O, C>
    ): TypedMessage<O, C>? = messageToShow[key.id]?.let(key.decoder::decode)
}

/**
 * Returns a [Flow] of [MessagingState.messageToShow] for the message surface of [key]. The flow emits again only when
 * the ID or the data of the message changes, not when only its metadata changes.
 */
fun <O : MessageSurfaceOptions, C : MessageContent> AppStore.messageFlow(
    key: MessageSurfaceKey<O, C>
): Flow<TypedMessage<O, C>?> =
    stateFlow
        .map { it.messaging.messageToShow[key.id] }
        .distinctUntilChangedBy { it?.id to it?.data }
        .map { it?.let(key.decoder::decode) }
