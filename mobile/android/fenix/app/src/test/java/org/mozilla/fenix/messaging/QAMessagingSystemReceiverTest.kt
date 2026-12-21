/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import kotlinx.coroutines.test.runTest
import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store
import mozilla.components.service.nimbus.messaging.Message
import mozilla.components.service.nimbus.messaging.MessageData
import mozilla.components.service.nimbus.messaging.StyleData
import org.junit.Assert.assertEquals
import org.junit.Test
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.ConsumeMessageToShow
import org.mozilla.fenix.components.appstate.AppState

class QAMessagingSystemReceiverTest {
    private val events = mutableListOf<Any>()

    private val recordingMiddleware =
        object : Middleware<AppState, AppAction> {
            override fun invoke(store: Store<AppState, AppAction>, next: (AppAction) -> Unit, action: AppAction) {
                events.add(action)
                next(action)
            }
        }

    @Test
    fun `WHEN resetting the messaging state THEN clear the metadata, consume the messages to show, and restore the messages`() =
        runTest {
            val homescreenMessage = createMessage(id = "homescreen-message", surface = FenixMessageSurfaceId.HOMESCREEN)
            val microsurveyMessage =
                createMessage(id = "microsurvey-message", surface = FenixMessageSurfaceId.MICROSURVEY)
            val appStore =
                AppStore(
                    AppState(
                        messaging =
                            MessagingState(
                                messages = listOf(homescreenMessage, microsurveyMessage),
                                messageToShow =
                                    mapOf(
                                        FenixMessageSurfaceId.HOMESCREEN to homescreenMessage,
                                        FenixMessageSurfaceId.MICROSURVEY to microsurveyMessage,
                                    ),
                            )
                    ),
                    listOf(recordingMiddleware),
                )

            resetMessagingState(
                appStore = appStore,
                clearMetadata = { events.add(METADATA_CLEARED) },
                restore = { events.add(MESSAGES_RESTORED) },
            )

            assertEquals(
                listOf(
                    METADATA_CLEARED,
                    ConsumeMessageToShow(FenixMessageSurfaceId.HOMESCREEN),
                    ConsumeMessageToShow(FenixMessageSurfaceId.MICROSURVEY),
                    MESSAGES_RESTORED,
                ),
                events,
            )
            assertEquals(emptyMap<String, Message>(), appStore.state.messaging.messageToShow)
        }

    @Test
    fun `WHEN logging the messaging state THEN log each message and each message to show`() {
        val homescreenMessage = createMessage(id = "homescreen-message", surface = FenixMessageSurfaceId.HOMESCREEN)
        val microsurveyMessage = createMessage(id = "microsurvey-message", surface = FenixMessageSurfaceId.MICROSURVEY)
        val lines = mutableListOf<String>()

        logMessagingState(
            state =
                MessagingState(
                    messages = listOf(homescreenMessage, microsurveyMessage),
                    messageToShow = mapOf(FenixMessageSurfaceId.HOMESCREEN to homescreenMessage),
                ),
            log = lines::add,
        )

        assertEquals(
            listOf(
                "messages: 2",
                "message: $homescreenMessage",
                "message: $microsurveyMessage",
                "messagesToShow: 1",
                "messageToShow[homescreen]: $homescreenMessage",
            ),
            lines,
        )
    }

    private fun createMessage(id: String, surface: String) =
        Message(
            id = id,
            data = MessageData(surface = surface),
            style = StyleData(),
            triggerIfAll = listOf(),
            metadata = Message.Metadata(id = id),
        )

    private companion object {
        const val METADATA_CLEARED = "clearMetadata"
        const val MESSAGES_RESTORED = "restore"
    }
}
