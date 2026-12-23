/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.nimbus.messaging

import android.content.Intent
import androidx.core.net.toUri
import java.util.UUID
import kotlin.test.assertNotNull
import kotlinx.coroutines.test.runTest
import mozilla.components.service.nimbus.GleanMetrics.Messaging as GleanMessaging
import mozilla.components.support.test.any
import mozilla.components.support.test.eq
import mozilla.components.support.test.robolectric.testContext
import mozilla.telemetry.glean.testing.GleanTestRule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import org.mozilla.experiments.nimbus.NullVariables
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class NimbusMessagingControllerTest {

    private val storage: NimbusMessagingStorage = mock(NimbusMessagingStorage::class.java)

    @get:Rule val gleanTestRule = GleanTestRule(testContext)

    private val deepLinkScheme = "deepLinkScheme"
    private val controller = NimbusMessagingController(storage, deepLinkScheme)

    @Before
    fun setup() {
        NullVariables.instance.setContext(testContext)
    }

    @Test
    fun `GIVEN message not expired WHEN calling onMessageDisplayed THEN record a messageShown event and update storage`() =
        runTest {
            val message = createMessage("id-1", style = StyleData(maxDisplayCount = 2))
            val displayedMessage = createMessage("id-1", style = StyleData(maxDisplayCount = 2), displayCount = 1)
            `when`(storage.onMessageDisplayed(eq(message), any())).thenReturn(displayedMessage)

            // Assert telemetry is initially null
            assertNull(GleanMessaging.messageShown.testGetValue())
            assertNull(GleanMessaging.messageExpired.testGetValue())

            controller.onMessageDisplayed(message)

            // Shown telemetry
            assertNotNull(GleanMessaging.messageShown.testGetValue())
            val shownEvent = GleanMessaging.messageShown.testGetValue()!!
            assertEquals(1, shownEvent.size)
            assertEquals(message.id, shownEvent.single().extra!!["message_key"])

            // Expired telemetry
            assertNull(GleanMessaging.messageExpired.testGetValue())

            verify(storage).onMessageDisplayed(eq(message), any())
        }

    @Test
    fun `GIVEN message is expired WHEN calling onMessageDisplayed THEN record messageShown, messageExpired events and update storage`() =
        runTest {
            val message = createMessage("id-1", style = StyleData(maxDisplayCount = 1), displayCount = 0)
            val displayedMessage = createMessage("id-1", style = StyleData(maxDisplayCount = 1), displayCount = 1)
            `when`(storage.onMessageDisplayed(any(), any())).thenReturn(displayedMessage)
            // Assert telemetry is initially null
            assertNull(GleanMessaging.messageShown.testGetValue())
            assertNull(GleanMessaging.messageExpired.testGetValue())

            controller.onMessageDisplayed(message)

            // Shown telemetry
            assertNotNull(GleanMessaging.messageShown.testGetValue())
            val shownEvent = GleanMessaging.messageShown.testGetValue()!!
            assertEquals(1, shownEvent.size)
            assertEquals(message.id, shownEvent.single().extra!!["message_key"])

            // Expired telemetry
            assertNotNull(GleanMessaging.messageExpired.testGetValue())
            val expiredEvent = GleanMessaging.messageExpired.testGetValue()!!
            assertEquals(1, expiredEvent.size)
            assertEquals(message.id, expiredEvent.single().extra!!["message_key"])

            verify(storage).onMessageDisplayed(message)
        }

    @Test
    fun `WHEN calling onMessageDismissed THEN record a messageDismissed event and update metadata`() = runTest {
        val message = createMessage("id-1")
        assertNull(GleanMessaging.messageDismissed.testGetValue())

        controller.onMessageDismissed(message)

        assertNotNull(GleanMessaging.messageDismissed.testGetValue())
        val event = GleanMessaging.messageDismissed.testGetValue()!!
        assertEquals(1, event.size)
        assertEquals(message.id, event.single().extra!!["message_key"])

        verify(storage).updateMetadata(message.metadata.copy(dismissed = true))
    }

    @Test
    fun `GIVEN action is URL WHEN calling processMessageActionToUri THEN record a clicked telemetry event`() {
        val message = createMessage("id-1")

        `when`(storage.generateUuidAndFormatAction(any())).thenReturn(Pair(null, "://mock-uri"))

        // Assert telemetry is initially null
        assertNull(GleanMessaging.messageClicked.testGetValue())

        val expectedUri = "$deepLinkScheme://mock-uri".toUri()

        val actualUri = controller.processMessageActionToUri(message.id, "action-name", message.messageAction)

        // Updated telemetry
        assertNotNull(GleanMessaging.messageClicked.testGetValue())
        val clickedEvent = GleanMessaging.messageClicked.testGetValue()!!
        assertEquals(1, clickedEvent.size)
        assertEquals(message.id, clickedEvent.single().extra!!["message_key"])

        assertEquals(expectedUri, actualUri)
    }

    @Test
    fun `GIVEN a URL with a {uuid} WHEN calling processMessageActionToUri THEN record a clicked telemetry event`() {
        val url = "http://mozilla.org?uuid={uuid}"
        val message = createMessage("id-1", action = "://open", actionParams = mapOf("url" to url))
        val uuid = UUID.randomUUID().toString()
        `when`(storage.generateUuidAndFormatAction(any())).thenReturn(Pair(uuid, "://mock-uri"))

        // Assert telemetry is initially null
        assertNull(GleanMessaging.messageClicked.testGetValue())

        val expectedUri = "$deepLinkScheme://mock-uri".toUri()

        val actualUri = controller.processMessageActionToUri(message.id, "action-name", message.messageAction)

        // Updated telemetry
        val clickedEvents = GleanMessaging.messageClicked.testGetValue()
        assertNotNull(clickedEvents)
        val clickedEvent = clickedEvents.single()
        assertEquals(message.id, clickedEvent.extra!!["message_key"])
        assertEquals(uuid, clickedEvent.extra!!["action_uuid"])

        assertEquals(expectedUri, actualUri)
    }

    @Test
    fun `GIVEN action is deeplink WHEN calling processMessageActionToUri THEN return a deeplink URI`() {
        val message = createMessage("id-1", action = "://a-deep-link")
        `when`(storage.generateUuidAndFormatAction(any())).thenReturn(Pair(null, message.data.action))

        // Assert telemetry is initially null
        assertNull(GleanMessaging.messageClicked.testGetValue())

        val expectedUri = "$deepLinkScheme${message.data.action}".toUri()
        val actualUri = controller.processMessageActionToUri(message.id, "action-name", message.messageAction)

        // Updated telemetry
        assertNotNull(GleanMessaging.messageClicked.testGetValue())
        val clickedEvent = GleanMessaging.messageClicked.testGetValue()!!
        assertEquals(1, clickedEvent.size)
        assertEquals(message.id, clickedEvent.single().extra!!["message_key"])

        assertEquals(expectedUri, actualUri)
    }

    @Test
    fun `GIVEN action unknown format WHEN calling processMessageActionToUri THEN return the action URI`() {
        val message = createMessage("id-1", action = "unknown")
        `when`(storage.generateUuidAndFormatAction(any())).thenReturn(Pair(null, message.data.action))

        // Assert telemetry is initially null
        assertNull(GleanMessaging.messageClicked.testGetValue())

        val expectedUri = message.data.action.toUri()
        val actualUri = controller.processMessageActionToUri(message.id, "action-name", message.messageAction)

        // Updated telemetry
        assertNotNull(GleanMessaging.messageClicked.testGetValue())
        val clickedEvent = GleanMessaging.messageClicked.testGetValue()!!
        assertEquals(1, clickedEvent.size)
        assertEquals(message.id, clickedEvent.single().extra!!["message_key"])

        assertEquals(expectedUri, actualUri)
    }

    @Test
    fun `GIVEN message WHEN calling onMessageClicked THEN update stored metadata for message`() = runTest {
        val message = createMessage("id-1")
        assertFalse(message.metadata.pressed)

        controller.onMessageClicked(message)

        val updatedMetadata = message.metadata.copy(pressed = true)
        verify(storage).updateMetadata(updatedMetadata)
    }

    @Test
    fun `WHEN getIntentForMessage is called THEN return a generated Intent with the processed Message action`() {
        val message = createMessage("id-1", action = "unknown")
        `when`(storage.generateUuidAndFormatAction(any())).thenReturn(Pair(null, message.data.action))
        assertNull(GleanMessaging.messageClicked.testGetValue())

        @Suppress("DEPRECATION") // Bug 2100814: `getIntentForMessage` is deprecated.
        val actualIntent = controller.getIntentForMessage(message, "action-name")

        // Updated telemetry
        assertNotNull(GleanMessaging.messageClicked.testGetValue())
        val event = GleanMessaging.messageClicked.testGetValue()!!
        assertEquals(1, event.size)
        assertEquals(mapOf("message_key" to message.id, "action_name" to "action-name"), event.single().extra)

        // The processed Intent data
        assertEquals(Intent.ACTION_VIEW, actualIntent!!.action)
        val expectedUri = message.data.action.toUri()
        assertEquals(expectedUri, actualIntent.data)
    }

    @Test
    fun `GIVEN an unknown action WHEN calling getIntentForMessage THEN report a malformed message and return null`() {
        val message = createMessage("id-1")
        `when`(storage.generateUuidAndFormatAction(any())).thenReturn(null)

        @Suppress("DEPRECATION") // Bug 2100814: `getIntentForMessage` is deprecated.
        assertNull(controller.getIntentForMessage(message, "action-name"))

        assertNull(GleanMessaging.messageClicked.testGetValue())
        verify(storage).reportMalformedMessage("id-1")
    }

    @Test
    fun `GIVEN stored messages contains a matching message WHEN calling getMessage THEN return the matching message`() =
        runTest {
            val message1 = createMessage("1")
            `when`(storage.getMessage(message1.id)).thenReturn(message1)
            val actualMessage = controller.getMessage(message1.id)

            assertEquals(message1, actualMessage)
        }

    @Test
    fun `GIVEN stored messages doesn't contain a matching message WHEN calling getMessage THEN return null`() =
        runTest {
            `when`(storage.getMessage("unknown id")).thenReturn(null)
            val actualMessage = controller.getMessage("unknown id")

            assertNull(actualMessage)
        }

    private fun createMessage(
        id: String,
        action: String = MessageData().action,
        actionParams: Map<String, String> = emptyMap(),
        style: StyleData = StyleData(),
        displayCount: Int = 0,
    ): Message =
        Message(
            id,
            data = MessageData(action = action, actionParams = actionParams),
            envelope = Message.Envelope(style = style),
            metadata = Message.Metadata(id, displayCount),
        )

    private val Message.messageAction: MessageAction
        get() = MessageAction(action = data.action, actionParams = data.actionParams)
}
