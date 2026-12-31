/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import android.os.Looper
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.engine.EngineSharedPreferencesListener.TrackerChanged
import org.mozilla.focus.ext.settings
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class TrackingProtectionPanelTest {

    @get:Rule val composeTestRule = createEmptyComposeRule()

    private var connectionInfoRequests = 0
    private val protectionToggles = mutableListOf<Boolean>()

    /** Each tracker policy update, with whether the tracker was blocked in the preferences when it was made. */
    private val policyUpdates = mutableListOf<PolicyUpdate>()

    @Test
    fun `GIVEN the certificate details link is shown THEN it replaces the connection security row`() {
        createPanel(showCertificateDetailsLink = true)

        node(TrackingProtectionPanelTestTags.SECURE_CONNECTION_LINK).assertExists()
        node(TrackingProtectionPanelTestTags.SECURITY_INFO).assertDoesNotExist()
    }

    @Test
    fun `GIVEN the certificate details link is not shown THEN the connection security row is shown instead`() {
        createPanel(showCertificateDetailsLink = false)

        node(TrackingProtectionPanelTestTags.SECURE_CONNECTION_LINK).assertDoesNotExist()
        node(TrackingProtectionPanelTestTags.SECURITY_INFO).assertExists()
    }

    @Test
    fun `WHEN the website presents a QWAC THEN the drag handle has more space under it`() {
        val panel = createPanel(showCertificateDetailsLink = true)
        assertEquals(dimension(R.dimen.bottom_sheet_drag_handle_bottom_margin), dragHandleBottomSpace(), DP_TOLERANCE)

        panel.updateQwacStatus(isQwac = true)
        composeTestRule.waitForIdle()

        assertEquals(
            dimension(R.dimen.bottom_sheet_drag_handle_bottom_margin_qwac),
            dragHandleBottomSpace(),
            DP_TOLERANCE,
        )
    }

    @Test
    fun `WHEN the certificate details link is clicked THEN the certificate details are opened`() {
        createPanel(showCertificateDetailsLink = true)

        node(TrackingProtectionPanelTestTags.SECURE_CONNECTION_LINK).performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(1, connectionInfoRequests)
    }

    @Test
    fun `WHEN the connection security row is clicked THEN the connection details are opened`() {
        createPanel(showCertificateDetailsLink = false)

        node(TrackingProtectionPanelTestTags.SECURITY_INFO).performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(1, connectionInfoRequests)
    }

    @Test
    fun `THEN the certificate details link is announced as a button that views the certificate details`() {
        createPanel(showCertificateDetailsLink = true)

        val link = node(TrackingProtectionPanelTestTags.SECURE_CONNECTION_LINK)
        link.assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
        assertEquals(
            testContext.getString(R.string.connection_details_view_certificate_details),
            link.fetchSemanticsNode().config.getOrNull(SemanticsActions.OnClick)?.label,
        )
    }

    @Test
    fun `WHEN the protection row is toggled THEN tracking protection is toggled and the panel is dismissed`() {
        val panel = createPanel(showCertificateDetailsLink = false)

        node(TrackingProtectionPanelTestTags.ENHANCED_TRACKING).performSemanticsAction(SemanticsActions.OnClick)
        shadowOf(Looper.getMainLooper()).idle()

        assertEquals(listOf(false), protectionToggles)
        assertFalse(panel.isShowing)
    }

    @Test
    fun `WHEN a tracker row is toggled THEN the preference is written before the tracking protection policy is updated`() {
        testContext.settings.setBlockAdTrackers(true)
        createPanel(showCertificateDetailsLink = false)

        node(TrackingProtectionPanelTestTags.ADVERTISING).performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(
            listOf(PolicyUpdate(TrackerChanged.ADVERTISING.tracker, enabled = false, blockedInPreferences = false)),
            policyUpdates,
        )
        node(TrackingProtectionPanelTestTags.ADVERTISING).assertIsOff()
    }

    @Test
    fun `WHEN the other trackers row is toggled THEN the content tracker policy is updated`() {
        testContext.settings.setBlockOtherTrackers(false)
        createPanel(showCertificateDetailsLink = false)

        node(TrackingProtectionPanelTestTags.CONTENT).performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(
            listOf(PolicyUpdate(TrackerChanged.CONTENT.tracker, enabled = true, blockedInPreferences = true)),
            policyUpdates,
        )
    }

    private fun createPanel(showCertificateDetailsLink: Boolean): TrackingProtectionPanel {
        val activity =
            Robolectric.buildActivity(AppCompatActivity::class.java)
                .also { it.get().setTheme(R.style.AppTheme) }
                .setup()
                .get()

        return TrackingProtectionPanel(
                context = activity,
                siteInfo =
                    SiteSecurityInfo(
                        tabUrl = "https://www.mozilla.org",
                        blockedTrackersCount = 0,
                        isTrackingProtectionOn = true,
                        isConnectionSecure = true,
                        showCertificateDetailsLink = showCertificateDetailsLink,
                    ),
                interactor =
                    object : TrackingProtectionPanelInteractor {
                        override fun toggleTrackingProtection(enabled: Boolean) {
                            protectionToggles.add(enabled)
                        }

                        override fun updateTrackingProtectionPolicy(tracker: String?, enabled: Boolean) {
                            policyUpdates.add(PolicyUpdate(tracker, enabled, isBlockedInPreferences(tracker)))
                        }

                        override fun showConnectionInfo() {
                            connectionInfoRequests++
                        }
                    },
            )
            .also {
                it.show()
                shadowOf(Looper.getMainLooper()).idle()
            }
    }

    private fun isBlockedInPreferences(tracker: String?): Boolean? {
        val settings = testContext.settings
        return when (tracker) {
            TrackerChanged.ADVERTISING.tracker -> settings.shouldBlockAdTrackers()
            TrackerChanged.ANALYTICS.tracker -> settings.shouldBlockAnalyticTrackers()
            TrackerChanged.SOCIAL.tracker -> settings.shouldBlockSocialTrackers()
            TrackerChanged.CONTENT.tracker -> settings.shouldBlockOtherTrackers()
            else -> null
        }
    }

    private fun node(tag: String) = composeTestRule.onNodeWithTag(tag)

    private fun dimension(id: Int): Float =
        testContext.resources.getDimension(id) / testContext.resources.displayMetrics.density

    /** The space under the drag handle bar, in dp: the drag handle's height minus the bar and the space above it. */
    private fun dragHandleBottomSpace(): Float =
        (node(PanelDragHandleTestTags.DRAG_HANDLE).getUnclippedBoundsInRoot().height - DRAG_HANDLE_BAR_AND_TOP_SPACE)
            .value

    private data class PolicyUpdate(val tracker: String?, val enabled: Boolean, val blockedInPreferences: Boolean?)

    private companion object {
        const val DP_TOLERANCE = 0.5f
        val DRAG_HANDLE_BAR_AND_TOP_SPACE = 12.dp
    }
}
