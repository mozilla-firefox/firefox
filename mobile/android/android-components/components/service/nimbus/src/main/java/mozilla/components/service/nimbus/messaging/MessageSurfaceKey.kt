/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.nimbus.messaging

/**
 * Identifies a message surface and the type of [TypedMessage] that it shows.
 *
 * Two keys are equal when their [id]s are equal.
 *
 * @property id The ID of the message surface.
 * @property decoder Decodes the messages for the message surface.
 */
class MessageSurfaceKey<out O : MessageSurfaceOptions, out C : MessageContent>(
    val id: MessageSurfaceId,
    val decoder: MessageDecoder<O, C>,
) {
    override fun equals(other: Any?) = other is MessageSurfaceKey<*, *> && other.id == id

    override fun hashCode() = id.hashCode()

    override fun toString() = "MessageSurfaceKey($id)"
}

/**
 * Returns the next message to show on the message surface of [key], and the message decoded by
 * [MessageSurfaceKey.decoder]. Returns null if there is no message to show, or if the message surface cannot show the
 * message.
 */
suspend fun <O : MessageSurfaceOptions, C : MessageContent> NimbusMessagingControllerInterface.getNextMessage(
    key: MessageSurfaceKey<O, C>
): Pair<Message, TypedMessage<O, C>>? {
    val message = getNextMessage(key.id) ?: return null
    return key.decoder.decode(message)?.let { message to it }
}
