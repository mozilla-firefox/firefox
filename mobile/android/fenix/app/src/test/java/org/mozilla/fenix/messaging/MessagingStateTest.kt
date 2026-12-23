/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import mozilla.components.service.nimbus.messaging.Message
import mozilla.components.service.nimbus.messaging.MessageContent
import mozilla.components.service.nimbus.messaging.MessageData
import mozilla.components.service.nimbus.messaging.MessageDecoder
import mozilla.components.service.nimbus.messaging.MessageSurfaceId
import mozilla.components.service.nimbus.messaging.MessageSurfaceKey
import mozilla.components.service.nimbus.messaging.MessageSurfaceOptions
import mozilla.components.service.nimbus.messaging.MicrosurveyConfig
import mozilla.components.service.nimbus.messaging.NoSurfaceOptions
import mozilla.components.service.nimbus.messaging.TypedMessage
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.experiments.nimbus.NullVariables
import org.mozilla.experiments.nimbus.StringHolder
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.ConsumeMessageToShow
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.UpdateMessageToShow
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class MessagingStateTest {
    private data class SheetOptions(val dismissOnOutsideClick: Boolean) : MessageSurfaceOptions

    private data class Card(val title: String?, val text: String) : MessageContent

    private data class Survey(val question: String, val utmContent: String?) : MessageContent

    private val cardKey = MessageSurfaceKey("card", MessageDecoder.of { Card(it.title, it.text) })

    private val sheetKey =
        MessageSurfaceKey(
            "sheet",
            MessageDecoder.of(
                surfaceOptions = { SheetOptions(dismissOnOutsideClick = it.buttonLabel == null) },
                content = { Card(it.title, it.text) },
            ),
        )

    private val surveyKey =
        MessageSurfaceKey(
            "survey",
            MessageDecoder.of { data -> data.microsurveyConfig?.let { Survey(data.text, it.utmContent) } },
        )

    @Before
    fun setup() {
        NullVariables.instance.setContext(testContext)
    }

    @Test
    fun `WHEN messageToShow is called with a key THEN return the decoded message or null`() {
        val state =
            MessagingState(
                messageToShow =
                    mapOf(
                        "card" to createMessage("message-1", "card", text = "Card"),
                        "survey" to createMessage("message-2", "survey", text = "Not a survey"),
                    )
            )

        assertEquals(TypedMessage("message-1", NoSurfaceOptions, Card(null, "Card")), state.messageToShow(cardKey))
        assertNull(state.messageToShow(surveyKey))
        assertNull(state.messageToShow(sheetKey))
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    @Test
    fun `WHEN the message to show changes THEN messageFlow emits the decoded message only when its ID or data changes`() =
        runTest {
            val appStore = AppStore()
            val emissions = mutableListOf<TypedMessage<NoSurfaceOptions, Card>?>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) {
                appStore.messageFlow(cardKey).toList(emissions)
            }

            val message = createMessage("message-1", "card", text = "Card")
            appStore.dispatch(UpdateMessageToShow(message))
            appStore.dispatch(
                UpdateMessageToShow(message.copy(metadata = Message.Metadata(id = "message-1", displayCount = 1)))
            )
            appStore.dispatch(UpdateMessageToShow(createMessage("message-2", "card", text = "Another card")))
            appStore.dispatch(ConsumeMessageToShow("card"))

            assertEquals(
                listOf(
                    null,
                    TypedMessage("message-1", NoSurfaceOptions, Card(null, "Card")),
                    TypedMessage("message-2", NoSurfaceOptions, Card(null, "Another card")),
                    null,
                ),
                emissions,
            )
        }

    private fun createMessage(
        id: String,
        surface: MessageSurfaceId,
        title: String? = null,
        text: String,
        buttonLabel: String? = null,
        microsurveyConfig: MicrosurveyConfig? = null,
    ) =
        Message(
            id = id,
            data =
                MessageData(
                    surface = surface,
                    title = title?.let { StringHolder(null, it) },
                    text = StringHolder(null, text),
                    buttonLabel = buttonLabel?.let { StringHolder(null, it) },
                    microsurveyConfig = microsurveyConfig,
                ),
            metadata = Message.Metadata(id = id),
        )
}
