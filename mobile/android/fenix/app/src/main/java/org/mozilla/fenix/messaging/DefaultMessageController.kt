/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import android.content.Intent
import mozilla.components.service.nimbus.messaging.MessageAction
import mozilla.components.service.nimbus.messaging.NimbusMessagingControllerInterface
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageClicked
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageDismissed
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageDisplayed

/** Handles default interactions with the ui of Nimbus Messaging messages. */
class DefaultMessageController(
    private val appStore: AppStore,
    private val messagingController: NimbusMessagingControllerInterface,
    private val processIntent: (Intent?) -> Unit,
) : MessageController {
    override fun onMessageDisplayed(id: String) {
        appStore.dispatch(MessageDisplayed(id))
    }

    override fun onMessagePressed(id: String, actionName: MessageController.ActionName, messageAction: MessageAction) {
        val intent = messagingController.getIntentForMessageAction(id, actionName.value, messageAction)
        processIntent(intent)

        appStore.dispatch(MessageClicked(id, actionName.value))
    }

    override fun onMessageDismissed(id: String) {
        appStore.dispatch(MessageDismissed(id))
    }
}
