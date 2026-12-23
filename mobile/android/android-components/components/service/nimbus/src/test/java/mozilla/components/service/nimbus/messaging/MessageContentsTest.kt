/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.nimbus.messaging

import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.experiments.nimbus.NullVariables
import org.mozilla.experiments.nimbus.StringHolder
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class MessageContentsTest {
    private val answers =
        listOf(
            MicrosurveyAnswer(text = StringHolder(null, "Yes"), ordering = 1),
            MicrosurveyAnswer(text = StringHolder(null, "No"), ordering = 0),
        )

    private val microsurveyConfig =
        MicrosurveyConfig(
            answers = answers,
            answerOrderingType = MicrosurveyOrdering.PINNED_RANDOMIZED,
            utmContent = "utm",
            maxNumberLines = 3,
        )

    @Before
    fun setup() {
        NullVariables.instance.setContext(testContext)
    }

    @Test
    fun `WHEN a homescreen card is decoded THEN return its title, text, button label, and action`() {
        val content = HomescreenCardContent.from(createData())

        assertEquals(
            HomescreenCardContent(
                title = "Title",
                text = "Text",
                buttonLabel = "Button",
                messageAction = content.messageAction,
            ),
            content,
        )
        assertEquals(EXPECTED_ACTION, content.messageAction.describe())
    }

    @Test
    fun `WHEN a notification is decoded THEN return its title, text, and action`() {
        val content = NotificationContent.from(createData())

        assertEquals(
            NotificationContent(title = "Title", text = "Text", messageAction = content.messageAction),
            content,
        )
        assertEquals(EXPECTED_ACTION, content.messageAction.describe())
    }

    @Test
    fun `WHEN a VPN settings card is decoded THEN return its title, title arguments, text, button label, and action`() {
        val content = SettingsVpnCardContent.from(createData())

        assertEquals(
            SettingsVpnCardContent(
                title = "Title",
                titleArgs = listOf("limit"),
                text = "Text",
                buttonLabel = "Button",
                messageAction = content.messageAction,
            ),
            content,
        )
        assertEquals(EXPECTED_ACTION, content.messageAction.describe())
    }

    @Test
    fun `GIVEN a VPN settings card without a config WHEN it is decoded THEN it has no title arguments`() {
        assertEquals(emptyList<String>(), SettingsVpnCardContent.from(createData(settingsVpnConfig = null)).titleArgs)
    }

    @Test
    fun `WHEN a microsurvey is decoded THEN return its title, question, and config`() {
        assertEquals(
            MicrosurveyContent(
                title = "Title",
                question = "Text",
                icon = null,
                answers = answers,
                answerOrderingType = MicrosurveyOrdering.PINNED_RANDOMIZED,
                utmContent = "utm",
                maxNumberLines = 3,
            ),
            MicrosurveyContent.from(createData()),
        )
    }

    @Test
    fun `GIVEN a microsurvey without a title, without answers, or without a config WHEN it is decoded THEN return null`() {
        val data =
            listOf(
                createData(title = null),
                createData(microsurveyConfig = MicrosurveyConfig(answers = emptyList())),
                createData(microsurveyConfig = null),
            )

        assertEquals(listOf(null, null, null), data.map(MicrosurveyContent::from))
    }

    @Test
    fun `WHEN the content type is read THEN the default content type is replaced by the given content type`() {
        assertEquals(
            listOf(MessageContentType.HOMESCREEN_CARD, MessageContentType.MICROSURVEY),
            listOf(MessageContentType.DEFAULT, MessageContentType.MICROSURVEY).map {
                createData(content = it).contentType(default = MessageContentType.HOMESCREEN_CARD)
            },
        )
    }

    private fun MessageAction.describe() = "$action $actionParams"

    private fun createData(
        content: MessageContentType = MessageContentType.DEFAULT,
        title: String? = "Title",
        microsurveyConfig: MicrosurveyConfig? = this.microsurveyConfig,
        settingsVpnConfig: SettingsVpnMessageConfig? = SettingsVpnMessageConfig(titleArgs = listOf("limit")),
    ) =
        MessageData(
            content = content,
            title = title?.let { StringHolder(null, it) },
            text = StringHolder(null, "Text"),
            buttonLabel = StringHolder(null, "Button"),
            action = "OPEN_URL",
            actionParams = mapOf("url" to "https://example.com"),
            microsurveyConfig = microsurveyConfig,
            settingsVpnConfig = settingsVpnConfig,
        )

    private companion object {
        const val EXPECTED_ACTION = "OPEN_URL {url=https://example.com}"
    }
}
