/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import mozilla.components.service.nimbus.messaging.MessageAction
import org.mozilla.fenix.GleanMetrics.Microsurvey
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageClicked
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageDismissed
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageDisplayed
import org.mozilla.fenix.settings.SupportUtils

private val PRIVACY_POLICY_URL =
    SupportUtils.getMozillaPageUrl(SupportUtils.MozillaPage.PRIVACY_NOTICE) +
        "?utm_medium=firefox-mobile&utm_source=modal&utm_campaign=microsurvey"

/**
 * Handles interactions with a microsurvey, and records the microsurvey telemetry.
 *
 * @param appStore The [AppStore] for dispatching actions.
 * @param openUrlInBrowser Callback to open a URL in the browser, used for the privacy notice link.
 */
class MicrosurveyMessageController(
    private val appStore: AppStore,
    private val openUrlInBrowser: (String) -> Unit = {},
) : MessageController {

    override fun onMessageDisplayed(id: String) {
        appStore.dispatch(MessageDisplayed(id))
    }

    override fun onMessagePressed(id: String, actionName: MessageController.ActionName, messageAction: MessageAction) {
        appStore.dispatch(MessageClicked(id, actionName.value))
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

        Microsurvey.privacyNoticeTapped.record(Microsurvey.PrivacyNoticeTappedExtra(surveyId = id))
        openUrlInBrowser(url)
    }

    /**
     * Handles the click event on the survey dismissal.
     *
     * @param id The id of the survey.
     */
    fun onMicrosurveyDismissed(id: String) {
        Microsurvey.dismissButtonTapped.record(Microsurvey.DismissButtonTappedExtra(surveyId = id))
        onMessageDismissed(id)
    }

    /**
     * Handles the click event when survey is shown.
     *
     * @param id The id of the survey.
     */
    fun onMicrosurveyShown(id: String) {
        Microsurvey.shown.record(Microsurvey.ShownExtra(surveyId = id))
    }

    private fun getPrivacyPolicyUrlFor(utmContent: String?) =
        if (utmContent == null) {
            PRIVACY_POLICY_URL
        } else {
            "$PRIVACY_POLICY_URL&utm_content=$utmContent"
        }

    /**
     * Handles a completed survey.
     *
     * @param id The id of message containing the completed survey.
     * @param answer The answer provided in the survey.
     */
    fun onSurveyCompleted(id: String, answer: String) {
        Microsurvey.confirmationShown.record(Microsurvey.ConfirmationShownExtra(surveyId = id))
        Microsurvey.submitButtonTapped.record(
            Microsurvey.SubmitButtonTappedExtra(surveyId = id, userSelection = answer)
        )
        appStore.dispatch(MessageClicked(id, MessageController.ActionName.PRIMARY_BUTTON.value))
    }
}
