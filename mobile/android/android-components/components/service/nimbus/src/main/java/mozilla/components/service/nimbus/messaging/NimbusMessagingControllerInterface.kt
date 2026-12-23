/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.nimbus.messaging

import android.content.Intent

/**
 * API for interacting with the messaging component.
 *
 * The primary methods for interacting with the component are:
 * - [getNextMessage] to get the next [Message] for a given surface.
 * - [onMessageDisplayed] to be called when the message is displayed.
 * - [onMessageClicked] and [getIntentForMessageAction] to be called when the user taps on the message, and to get the
 *   action for the message.
 * - [onMessageDismissed] to be called when the user dismisses the message.
 */
interface NimbusMessagingControllerInterface {
    /** Get all messages currently on the system. This includes any that have expired, dismissed or clicked upon. */
    suspend fun getMessages(): List<Message>

    /**
     * Selects the next available message for the given surface from the given list of messages.
     *
     * The values in [triggerContext] are added to the custom attributes under the key `triggerContext` when the JEXL
     * triggers are evaluated.
     */
    fun getNextMessage(
        surfaceId: MessageSurfaceId,
        messages: List<Message>,
        triggerContext: Map<String, Any?>? = null,
    ): Message?

    /** A convenience method for `getNextMessage(surfaceId, getMessages())`. */
    suspend fun getNextMessage(surfaceId: MessageSurfaceId): Message?

    /** Records telemetry and metadata for a newly processed displayed message. */
    suspend fun onMessageDisplayed(displayedMessage: Message, bootIdentifier: String? = null): Message

    /**
     * Called when a message has been dismissed by the user.
     *
     * Records a messageDismissed event, and records that the message has been dismissed.
     */
    suspend fun onMessageDismissed(message: Message)

    /**
     * Called once the user has clicked on a message.
     *
     * This records that the message has been clicked on, but does not record a glean event. That should be done when
     * calling [getIntentForMessageAction].
     */
    suspend fun onMessageClicked(message: Message)

    /**
     * Create and return the relevant [Intent] for the given [Message].
     *
     * @param message the [Message] to create the [Intent] for.
     * @param actionName the name of the action, recorded in the telemetry. The app determines the name.
     * @return an [Intent] using the processed [Message], or null if the action of the [Message] is unknown.
     */
    @Deprecated(
        "Does not use MessageAction type",
        ReplaceWith(
            "getIntentForMessageAction(message.id, actionName, " +
                "MessageAction(action = message.data.action, actionParams = message.data.actionParams))",
            "mozilla.components.service.nimbus.messaging.MessageAction",
        ),
    )
    fun getIntentForMessage(message: Message, actionName: String): Intent? =
        getIntentForMessageAction(
            message.id,
            actionName,
            MessageAction(action = message.data.action, actionParams = message.data.actionParams),
        )

    /**
     * Create and return the relevant [Intent] for the given [MessageAction] of a message.
     *
     * @param messageId the [Message.id] of the message the [messageAction] belongs to.
     * @param actionName the name of the [messageAction], recorded in the telemetry. The app determines the name.
     * @param messageAction the [MessageAction] to create the [Intent] for.
     * @return an [Intent] using the processed [MessageAction], or null if the action of the [messageAction] is unknown.
     */
    fun getIntentForMessageAction(messageId: String, actionName: String, messageAction: MessageAction): Intent?

    /**
     * Will attempt to get the [Message] for the given [id].
     *
     * @param id the [Message.id] of the [Message] to try to match.
     * @return the [Message] with a matching [id], or null if no [Message] has a matching [id].
     */
    suspend fun getMessage(id: String): Message?
}
