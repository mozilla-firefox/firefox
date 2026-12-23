/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.nimbus.messaging

import kotlinx.coroutines.test.runTest
import mozilla.components.support.test.mock
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.experiments.nimbus.NullVariables
import org.mozilla.experiments.nimbus.StringHolder
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class TypedMessageTest {
    private data class SheetOptions(val dismissOnOutsideClick: Boolean) : MessageSurfaceOptions

    private data class Card(val title: String?, val text: String) : MessageContent

    private data class Survey(val question: String, val utmContent: String?) : MessageContent

    private sealed interface CardOrSurvey : MessageContent {
        data class Card(val title: String?, val text: String) : CardOrSurvey

        data class Survey(val question: String, val utmContent: String?) : CardOrSurvey
    }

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

    private val cardOrSurveyKey =
        MessageSurfaceKey(
            "card_or_survey",
            MessageDecoder.of { data ->
                data.microsurveyConfig?.let { CardOrSurvey.Survey(data.text, it.utmContent) }
                    ?: CardOrSurvey.Card(data.title, data.text)
            },
        )

    @Before
    fun setup() {
        NullVariables.instance.setContext(testContext)
    }

    @Test
    fun `GIVEN a surface without options WHEN a message is decoded THEN return the content with no surface options`() {
        val message = createMessage("message-1", "card", title = "Title", text = "Text")

        assertEquals(
            TypedMessage("message-1", NoSurfaceOptions, Card("Title", "Text")),
            cardKey.decoder.decode(message),
        )
    }

    @Test
    fun `GIVEN a surface with options WHEN messages are decoded THEN decode the options from each message`() {
        val messages =
            listOf(
                createMessage("message-1", "sheet", text = "No button"),
                createMessage("message-2", "sheet", text = "Button", buttonLabel = "OK"),
            )

        assertEquals(
            listOf(
                TypedMessage("message-1", SheetOptions(dismissOnOutsideClick = true), Card(null, "No button")),
                TypedMessage("message-2", SheetOptions(dismissOnOutsideClick = false), Card(null, "Button")),
            ),
            messages.map { sheetKey.decoder.decode(it) },
        )
    }

    @Test
    fun `GIVEN a surface that shows two content types WHEN messages are decoded THEN return the type for each message`() {
        val messages =
            listOf(
                createMessage("message-1", "card_or_survey", title = "Title", text = "Text"),
                createMessage(
                    "message-2",
                    "card_or_survey",
                    text = "Question?",
                    microsurveyConfig = MicrosurveyConfig(utmContent = "utm"),
                ),
            )

        assertEquals(
            listOf(
                TypedMessage("message-1", NoSurfaceOptions, CardOrSurvey.Card("Title", "Text")),
                TypedMessage("message-2", NoSurfaceOptions, CardOrSurvey.Survey("Question?", "utm")),
            ),
            messages.map { cardOrSurveyKey.decoder.decode(it) },
        )
    }

    @Test
    fun `GIVEN a message that the surface cannot show WHEN it is decoded THEN return null`() {
        val message = createMessage("message-1", "survey", text = "Not a survey")

        assertNull(surveyKey.decoder.decode(message))
    }

    @Test
    fun `WHEN two keys have the same ID THEN they are equal`() {
        val otherCardKey = MessageSurfaceKey("card", MessageDecoder.of { Card(null, it.text) })

        assertEquals(cardKey, otherCardKey)
        assertEquals(cardKey.hashCode(), otherCardKey.hashCode())
        assertNotEquals(cardKey, sheetKey)
    }

    @Test
    fun `WHEN getNextMessage is called with a key THEN return the next message and the decoded message, or null`() =
        runTest {
            val survey =
                createMessage(
                    "message-1",
                    "survey",
                    text = "Question?",
                    microsurveyConfig = MicrosurveyConfig(utmContent = "utm"),
                )
            val notSurvey = createMessage("message-2", "other_survey", text = "Not a survey")
            val nextMessages = mapOf("survey" to survey, "other_survey" to notSurvey)
            val controller =
                object : NimbusMessagingControllerInterface by mock<NimbusMessagingControllerInterface>() {
                    override suspend fun getNextMessage(surfaceId: MessageSurfaceId) = nextMessages[surfaceId]
                }
            val otherSurveyKey = MessageSurfaceKey("other_survey", surveyKey.decoder)

            assertEquals(
                listOf(survey to TypedMessage("message-1", NoSurfaceOptions, Survey("Question?", "utm")), null, null),
                listOf(
                    controller.getNextMessage(surveyKey),
                    controller.getNextMessage(otherSurveyKey),
                    controller.getNextMessage(cardKey),
                ),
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
