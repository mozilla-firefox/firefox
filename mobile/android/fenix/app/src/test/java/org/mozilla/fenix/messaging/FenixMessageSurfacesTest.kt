/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import mozilla.components.service.nimbus.messaging.Message
import mozilla.components.service.nimbus.messaging.MessageContentType
import mozilla.components.service.nimbus.messaging.MessageContentType.DEFAULT
import mozilla.components.service.nimbus.messaging.MessageContentType.HOMESCREEN_CARD
import mozilla.components.service.nimbus.messaging.MessageContentType.MICROSURVEY
import mozilla.components.service.nimbus.messaging.MessageContentType.NOTIFICATION
import mozilla.components.service.nimbus.messaging.MessageContentType.SETTINGS_VPN_CARD
import mozilla.components.service.nimbus.messaging.MessageData
import mozilla.components.service.nimbus.messaging.MessageSurfaceId
import mozilla.components.service.nimbus.messaging.MicrosurveyAnswer
import mozilla.components.service.nimbus.messaging.MicrosurveyConfig
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.experiments.nimbus.NullVariables
import org.mozilla.experiments.nimbus.StringHolder
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class FenixMessageSurfacesTest {
    @Before
    fun setup() {
        NullVariables.instance.setContext(testContext)
    }

    @Test
    fun `WHEN each surface decodes each content type THEN return the content types that the surface shows`() {
        val actual =
            FenixMessageSurfaces.all.mapValues { (id, key) ->
                MessageContentType.entries.filter { key.decoder.decode(createMessage(id, it)) != null }
            }

        assertEquals(
            mapOf(
                "notification" to listOf(DEFAULT, NOTIFICATION),
                "homescreen" to listOf(DEFAULT, HOMESCREEN_CARD),
                "survey" to listOf(DEFAULT, HOMESCREEN_CARD),
                "microsurvey" to listOf(DEFAULT, MICROSURVEY),
                "settings_vpn" to listOf(DEFAULT, SETTINGS_VPN_CARD),
            ),
            actual,
        )
    }

    private fun createMessage(surface: MessageSurfaceId, content: MessageContentType) =
        Message(
            id = "$surface-$content",
            data =
                MessageData(
                    surface = surface,
                    content = content,
                    title = StringHolder(null, "Title"),
                    microsurveyConfig = MicrosurveyConfig(answers = listOf(MicrosurveyAnswer())),
                ),
            metadata = Message.Metadata(id = "$surface-$content"),
        )
}
