/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.nimbus.messaging

/** The options of a message surface, decoded from a message. */
interface MessageSurfaceOptions

/** The options of a message surface that has no options. */
data object NoSurfaceOptions : MessageSurfaceOptions

/** The content of a message, decoded from a message. */
interface MessageContent

/**
 * A message in the form that one message surface shows.
 *
 * @property id The ID of the message. Message surfaces use it to report what the user does with the message.
 * @property surfaceOptions The options of the message surface for this message.
 * @property content The content of the message. A surface that shows more than one type of content uses a sealed type.
 */
data class TypedMessage<out O : MessageSurfaceOptions, out C : MessageContent>(
    val id: String,
    val surfaceOptions: O,
    val content: C,
)

/** Decodes a [Message] into the [TypedMessage] that one message surface shows. */
fun interface MessageDecoder<out O : MessageSurfaceOptions, out C : MessageContent> {
    /** Returns the [TypedMessage] for [message], or null if the message surface cannot show [message]. */
    fun decode(message: Message): TypedMessage<O, C>?

    companion object {
        /**
         * Returns a [MessageDecoder] that decodes the surface options with [surfaceOptions] and the content with
         * [content]. If either function returns null, the decoder returns null.
         */
        fun <O : MessageSurfaceOptions, C : MessageContent> of(
            surfaceOptions: (MessageData) -> O?,
            content: (MessageData) -> C?,
        ): MessageDecoder<O, C> = MessageDecoder { message ->
            surfaceOptions(message.data)?.let { o ->
                content(message.data)?.let { c -> TypedMessage(message.id, o, c) }
            }
        }

        /** Returns a [MessageDecoder] for a message surface that has no options. */
        fun <C : MessageContent> of(content: (MessageData) -> C?): MessageDecoder<NoSurfaceOptions, C> =
            of(surfaceOptions = { NoSurfaceOptions }, content = content)

        /**
         * Returns a [MessageDecoder] for a message surface that has no options and shows only one content [type]. A
         * message with the `default` content type has the content type [type].
         *
         * @param type The content type that the message surface shows.
         * @param content Returns the content of a message, or null if the message has no valid content of [type].
         */
        fun <C : MessageContent> of(
            type: MessageContentType,
            content: (MessageData) -> C?,
        ): MessageDecoder<NoSurfaceOptions, C> = of { data ->
            if (data.contentType(default = type) == type) content(data) else null
        }
    }
}
