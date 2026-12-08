/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import android.content.Intent
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import mozilla.components.service.nimbus.messaging.Message
import mozilla.components.service.nimbus.messaging.MessageData
import mozilla.components.service.nimbus.messaging.NimbusMessagingControllerInterface
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageClicked
import org.mozilla.fenix.helpers.FenixGleanTestRule
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class DefaultMessageControllerTest {

    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    private val messagingController: NimbusMessagingControllerInterface = mockk(relaxed = true)
    private lateinit var defaultMessageController: DefaultMessageController
    private val appStore: AppStore = mockk(relaxed = true)
    private val processIntentCalls = mutableListOf<Intent?>()
    private val processIntent: (Intent?) -> Unit = { processIntentCalls.add(it) }

    @Before
    fun setup() {
        defaultMessageController =
            DefaultMessageController(
                messagingController = messagingController,
                appStore = appStore,
                processIntent = processIntent,
            )
    }

    @Test
    fun `WHEN calling onMessagePressed THEN process the action intent and update the app store`() {
        val message = mockMessage()
        every { messagingController.getIntentForMessage(message, "primary_button") }.returns(Intent())

        defaultMessageController.onMessagePressed(message)

        verify { messagingController.getIntentForMessage(message, "primary_button") }
        assertEquals(1, processIntentCalls.size)
        verify { appStore.dispatch(MessageClicked("id", "primary_button")) }
    }

    @Test
    fun `WHEN calling onMessagePressed with an action name THEN pass the action name to the intent and the app store`() {
        val message = mockMessage()
        every { messagingController.getIntentForMessage(message, "secondary_button") }.returns(Intent())

        defaultMessageController.onMessagePressed(message, MessageController.ActionName.SECONDARY_BUTTON)

        verify { messagingController.getIntentForMessage(message, "secondary_button") }
        assertEquals(1, processIntentCalls.size)
        verify { appStore.dispatch(MessageClicked("id", "secondary_button")) }
    }

    @Test
    fun `WHEN calling onMessageDisplayed THEN update the app store`() {
        defaultMessageController.onMessageDisplayed("id")

        verify { appStore.dispatch(AppAction.MessagingAction.MessageDisplayed("id")) }
    }

    @Test
    fun `WHEN calling onMessageDismissed THEN update the app store`() {
        defaultMessageController.onMessageDismissed("id")

        verify { appStore.dispatch(AppAction.MessagingAction.MessageDismissed("id")) }
    }

    private fun mockMessage(data: MessageData = MessageData()) =
        Message(
            id = "id",
            data = data,
            style = mockk(relaxed = true),
            action = "action",
            triggerIfAll = emptyList(),
            excludeIfAny = emptyList(),
            metadata =
                Message.Metadata(
                    id = "id",
                    displayCount = 0,
                    pressed = false,
                    dismissed = false,
                ),
        )
}
