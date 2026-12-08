/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import mozilla.components.service.nimbus.messaging.Message
import mozilla.components.service.nimbus.messaging.MessageAction

/** Controls all the interactions with a [Message]. */
interface MessageController {
    /** Indicates the message with the given [id] was displayed to a user. */
    fun onMessageDisplayed(id: String)

    /**
     * Indicates the [messageAction] with the given [actionName] of the message with the given [id] was pressed by a
     * user.
     */
    fun onMessagePressed(id: String, actionName: ActionName, messageAction: MessageAction)

    /** Indicates the message with the given [id] was dismissed by a user. */
    fun onMessageDismissed(id: String)

    /**
     * The names of the actions of a message, recorded in the telemetry.
     *
     * @property value The name recorded in the telemetry.
     */
    enum class ActionName(val value: String) {
        PRIMARY_BUTTON("primary_button"),
        SECONDARY_BUTTON("secondary_button"),
        LEARN_MORE_LINK("learn_more_link"),
    }
}
