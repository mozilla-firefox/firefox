/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.nimbus.messaging

import android.graphics.drawable.Drawable
import org.mozilla.experiments.nimbus.Res

/**
 * A card with a title, a text, and a button.
 *
 * @property title The title of the card.
 * @property text The text of the card.
 * @property buttonLabel The text on the button of the card.
 * @property messageAction The action of the button of the card, with its parameters.
 */
data class HomescreenCardContent(
    val title: String?,
    val text: String,
    val buttonLabel: String?,
    val messageAction: MessageAction,
) : MessageContent {
    companion object {
        /** Returns the [HomescreenCardContent] of [data]. */
        fun from(data: MessageData) =
            HomescreenCardContent(
                title = data.title,
                text = data.text,
                buttonLabel = data.buttonLabel,
                messageAction = MessageAction(action = data.action, actionParams = data.actionParams),
            )
    }
}

/**
 * A notification with a title and a text.
 *
 * @property title The title of the notification.
 * @property text The text of the notification.
 * @property messageAction The action of a click on the notification, with its parameters.
 */
data class NotificationContent(
    val title: String?,
    val text: String,
    val messageAction: MessageAction,
) : MessageContent {
    companion object {
        /** Returns the [NotificationContent] of [data]. */
        fun from(data: MessageData) =
            NotificationContent(
                title = data.title,
                text = data.text,
                messageAction = MessageAction(action = data.action, actionParams = data.actionParams),
            )
    }
}

/**
 * A microsurvey.
 *
 * @property title The title of the microsurvey prompt.
 * @property question The question of the microsurvey.
 * @property icon The icon of the microsurvey.
 * @property answers The answers of the microsurvey. There is at least one answer.
 * @property answerOrderingType The order of the answers of the microsurvey.
 * @property utmContent The "utm_content" parameter of the privacy notice URL.
 * @property maxNumberLines The maximum number of lines of the microsurvey text.
 */
data class MicrosurveyContent(
    val title: String,
    val question: String,
    val icon: Res<Drawable>?,
    val answers: List<MicrosurveyAnswer>,
    val answerOrderingType: MicrosurveyOrdering,
    val utmContent: String?,
    val maxNumberLines: Int,
) : MessageContent {
    companion object {
        /** Returns the [MicrosurveyContent] of [data], or null if [data] has no title or no answers. */
        fun from(data: MessageData): MicrosurveyContent? {
            val title = data.title ?: return null
            val config = data.microsurveyConfig?.takeIf { it.answers.isNotEmpty() } ?: return null
            return MicrosurveyContent(
                title = title,
                question = data.text,
                icon = config.icon,
                answers = config.answers,
                answerOrderingType = config.answerOrderingType,
                utmContent = config.utmContent,
                maxNumberLines = config.maxNumberLines,
            )
        }
    }
}

/**
 * A card in the VPN settings, with a title that has arguments, a text, and a button.
 *
 * @property title The title of the card, which can have placeholders for the [titleArgs].
 * @property titleArgs The keys of the arguments of the [title], in positional order.
 * @property text The text of the card.
 * @property buttonLabel The text on the button of the card.
 * @property messageAction The action of the button of the card, with its parameters.
 */
data class SettingsVpnCardContent(
    val title: String?,
    val titleArgs: List<String>,
    val text: String,
    val buttonLabel: String?,
    val messageAction: MessageAction,
) : MessageContent {
    companion object {
        /** Returns the [SettingsVpnCardContent] of [data]. */
        fun from(data: MessageData) =
            SettingsVpnCardContent(
                title = data.title,
                titleArgs = data.settingsVpnConfig?.titleArgs ?: emptyList(),
                text = data.text,
                buttonLabel = data.buttonLabel,
                messageAction = MessageAction(action = data.action, actionParams = data.actionParams),
            )
    }
}

/** Returns the content type of this data. A message surface replaces the `default` content type with [default]. */
fun MessageData.contentType(default: MessageContentType): MessageContentType =
    if (content == MessageContentType.DEFAULT) default else content
