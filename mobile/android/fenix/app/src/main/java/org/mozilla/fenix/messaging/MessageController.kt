/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import mozilla.components.service.nimbus.messaging.Message

/** Controls all the interactions with a [Message]. */
interface MessageController {
    /** Indicates the message with the given [id] was displayed to a user. */
    fun onMessageDisplayed(id: String)

    /** Indicates the action with the given [actionName] of the provided [message] was pressed by a user. */
    fun onMessagePressed(message: Message, actionName: ActionName = ActionName.PRIMARY_BUTTON)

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
