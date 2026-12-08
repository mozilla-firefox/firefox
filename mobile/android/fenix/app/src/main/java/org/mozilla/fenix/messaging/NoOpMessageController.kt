/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import mozilla.components.service.nimbus.messaging.Message
import mozilla.components.service.nimbus.messaging.MessageAction

/** A [MessageController] that ignores all the interactions with a [Message], for example in previews and tests. */
object NoOpMessageController : MessageController {
    override fun onMessageDisplayed(id: String) = Unit

    override fun onMessagePressed(id: String, actionName: MessageController.ActionName, messageAction: MessageAction) =
        Unit

    override fun onMessageDismissed(id: String) = Unit
}
