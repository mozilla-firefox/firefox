/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import mozilla.components.service.nimbus.messaging.HomescreenCardContent
import mozilla.components.service.nimbus.messaging.MessageContentType
import mozilla.components.service.nimbus.messaging.MessageDecoder
import mozilla.components.service.nimbus.messaging.MessageSurfaceId
import mozilla.components.service.nimbus.messaging.MessageSurfaceKey
import mozilla.components.service.nimbus.messaging.MicrosurveyContent
import mozilla.components.service.nimbus.messaging.NotificationContent
import mozilla.components.service.nimbus.messaging.SettingsVpnCardContent

/**
 * The [MessageSurfaceKey]s of the Fenix message surfaces. Each key decides the type of message that its surface shows.
 */
object FenixMessageSurfaces {
    /** A local notification in the background, like a push notification. */
    val NOTIFICATION =
        MessageSurfaceKey(
            FenixMessageSurfaceId.NOTIFICATION,
            MessageDecoder.of(MessageContentType.NOTIFICATION, NotificationContent::from),
        )

    /** A banner in the homescreen. */
    val HOMESCREEN =
        MessageSurfaceKey(
            FenixMessageSurfaceId.HOMESCREEN,
            MessageDecoder.of(MessageContentType.HOMESCREEN_CARD, HomescreenCardContent::from),
        )

    /** A survey dialog that is intended to be disruptive. */
    val SURVEY =
        MessageSurfaceKey(
            FenixMessageSurfaceId.SURVEY,
            MessageDecoder.of(MessageContentType.HOMESCREEN_CARD, HomescreenCardContent::from),
        )

    /** A microsurvey UI for a specific feature. */
    val MICROSURVEY =
        MessageSurfaceKey(
            FenixMessageSurfaceId.MICROSURVEY,
            MessageDecoder.of(MessageContentType.MICROSURVEY, MicrosurveyContent::from),
        )

    /** An informational card in VPN settings. */
    val SETTINGS_VPN =
        MessageSurfaceKey(
            FenixMessageSurfaceId.SETTINGS_VPN,
            MessageDecoder.of(MessageContentType.SETTINGS_VPN_CARD, SettingsVpnCardContent::from),
        )

    /** The keys of all of the Fenix message surfaces, by surface ID. */
    val all: Map<MessageSurfaceId, MessageSurfaceKey<*, *>> =
        listOf(NOTIFICATION, HOMESCREEN, SURVEY, MICROSURVEY, SETTINGS_VPN).associateBy { it.id }
}
