/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import mozilla.components.service.nimbus.messaging.Message
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageClicked
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageDismissed
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MicrosurveyAction
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MicrosurveyAction.Completed
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MicrosurveyAction.OnPrivacyNoticeTapped
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MicrosurveyAction.SentConfirmationShown
import org.mozilla.fenix.settings.SupportUtils

private val PRIVACY_POLICY_URL =
    SupportUtils.getMozillaPageUrl(SupportUtils.MozillaPage.PRIVACY_NOTICE) +
        "?utm_medium=firefox-mobile&utm_source=modal&utm_campaign=microsurvey"

/**
 * Handles interactions with a microsurvey.
 *
 * @param appStore The [AppStore] for dispatching actions.
 * @param openUrlInBrowser Callback to open a URL in the browser.
 */
class MicrosurveyMessageController(
    private val appStore: AppStore,
    private val openUrlInBrowser: (String) -> Unit,
) : MessageController {

    override fun onMessagePressed(message: Message) {
        appStore.dispatch(MessageClicked(message.id))
    }

    override fun onMessageDismissed(id: String) {
        appStore.dispatch(MessageDismissed(id))
    }

    /**
     * Handles the click event on the privacy link within a message.
     *
     * @param id The id of message containing the survey.
     * @param utmContent Optional utm parameter to add to the privacy policy URL.
     */
    fun onPrivacyPolicyLinkClicked(id: String, utmContent: String? = null) {
        val url = getPrivacyPolicyUrlFor(utmContent)

        appStore.dispatch(OnPrivacyNoticeTapped(id))
        openUrlInBrowser(url)
    }

    /**
     * Handles the click event on the survey dismissal.
     *
     * @param id The id of the survey.
     */
    fun onMicrosurveyDismissed(id: String) {
        appStore.dispatch(MicrosurveyAction.Dismissed(id))
    }

    /**
     * Handles the click event when survey is shown.
     *
     * @param id The id of the survey.
     */
    fun onMicrosurveyShown(id: String) {
        appStore.dispatch(MicrosurveyAction.Shown(id))
    }

    private fun getPrivacyPolicyUrlFor(utmContent: String?) =
        if (utmContent == null) {
            PRIVACY_POLICY_URL
        } else {
            "$PRIVACY_POLICY_URL&utm_content=$utmContent"
        }

    /**
     * Dispatches an action when a survey is completed.
     *
     * @param id The id of message containing the completed survey.
     * @param answer The answer provided in the survey.
     */
    fun onSurveyCompleted(id: String, answer: String) {
        appStore.dispatch(SentConfirmationShown(id))
        appStore.dispatch(Completed(id, answer))
    }
}
