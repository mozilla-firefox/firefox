/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import mozilla.components.service.nimbus.messaging.Message
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.Microsurvey
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageClicked
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageDismissed
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.MessageDisplayed
import org.mozilla.fenix.helpers.FenixGleanTestRule
import org.mozilla.fenix.settings.SupportUtils
import org.robolectric.RobolectricTestRunner

private const val ID = "microsurvey-id"

private val PRIVACY_POLICY_URL =
    SupportUtils.getMozillaPageUrl(SupportUtils.MozillaPage.PRIVACY_NOTICE) +
        "?utm_medium=firefox-mobile&utm_source=modal&utm_campaign=microsurvey"

@RunWith(RobolectricTestRunner::class)
class MicrosurveyMessageControllerTest {

    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    private val appStore: AppStore = mockk(relaxed = true)
    private val openUrlInBrowserCalls = mutableListOf<String>()
    private val controller =
        MicrosurveyMessageController(
            appStore = appStore,
            openUrlInBrowser = { openUrlInBrowserCalls.add(it) },
        )

    @Test
    fun `WHEN calling onMessagePressed THEN update the app store with the MessageClicked action`() {
        val message: Message = mockk(relaxed = true) { every { id } returns ID }

        controller.onMessagePressed(message, MessageController.ActionName.LEARN_MORE_LINK)

        verify { appStore.dispatch(MessageClicked(ID, "learn_more_link")) }
    }

    @Test
    fun `WHEN calling onMessageDisplayed THEN update the app store with the MessageDisplayed action`() {
        controller.onMessageDisplayed(ID)

        verify { appStore.dispatch(MessageDisplayed(ID)) }
    }

    @Test
    fun `WHEN calling onMessageDismissed THEN update the app store with the MessageDismissed action`() {
        controller.onMessageDismissed(ID)

        verify { appStore.dispatch(MessageDismissed(ID)) }
    }

    @Test
    fun `GIVEN has utmContent WHEN calling onPrivacyPolicyLinkClicked THEN record the tap and open the privacy URL appended with the utmContent`() {
        controller.onPrivacyPolicyLinkClicked(ID, "homepage")

        assertEquals(listOf(mapOf("survey_id" to ID)), Microsurvey.privacyNoticeTapped.testGetValue()?.map { it.extra })
        assertEquals(listOf("$PRIVACY_POLICY_URL&utm_content=homepage"), openUrlInBrowserCalls)
    }

    @Test
    fun `GIVEN no utmContent WHEN calling onPrivacyPolicyLinkClicked THEN record the tap and open the privacy URL`() {
        controller.onPrivacyPolicyLinkClicked(ID)

        assertEquals(listOf(mapOf("survey_id" to ID)), Microsurvey.privacyNoticeTapped.testGetValue()?.map { it.extra })
        assertEquals(listOf(PRIVACY_POLICY_URL), openUrlInBrowserCalls)
    }

    @Test
    fun `WHEN calling onSurveyCompleted THEN record the completion and click the message`() {
        controller.onSurveyCompleted(ID, "satisfied")

        assertEquals(listOf(mapOf("survey_id" to ID)), Microsurvey.confirmationShown.testGetValue()?.map { it.extra })
        assertEquals(
            listOf(mapOf("survey_id" to ID, "user_selection" to "satisfied")),
            Microsurvey.submitButtonTapped.testGetValue()?.map { it.extra },
        )
        verify { appStore.dispatch(MessageClicked(ID, "primary_button")) }
    }

    @Test
    fun `WHEN calling onMicrosurveyShown THEN record the shown event`() {
        controller.onMicrosurveyShown(ID)

        assertEquals(listOf(mapOf("survey_id" to ID)), Microsurvey.shown.testGetValue()?.map { it.extra })
    }

    @Test
    fun `WHEN calling onMicrosurveyDismissed THEN record the dismissal and dismiss the message`() {
        controller.onMicrosurveyDismissed(ID)

        assertEquals(listOf(mapOf("survey_id" to ID)), Microsurvey.dismissButtonTapped.testGetValue()?.map { it.extra })
        verify { appStore.dispatch(MessageDismissed(ID)) }
    }
}
