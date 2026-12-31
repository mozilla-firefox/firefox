/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class TrackingProtectionPanelContentTest {

    @get:Rule val composeTestRule = createComposeRule()

    private var connectionClicks = 0
    private val protectionToggles = mutableListOf<Boolean>()
    private val trackerToggles = mutableListOf<Pair<TrackerCategory, Boolean>>()

    private fun setContent(state: TrackingProtectionPanelUiState) {
        composeTestRule.setContent {
            FocusTheme {
                TrackingProtectionPanelContent(
                    state = state,
                    onConnectionClick = { connectionClicks++ },
                    onTrackingProtectionToggle = { protectionToggles.add(it) },
                    onTrackerToggle = { category, enabled -> trackerToggles.add(category to enabled) },
                )
            }
        }
    }

    @Test
    fun `WHEN the content is shown THEN the host and the trackers count are shown`() {
        setContent(STATE)

        node(TrackingProtectionPanelTestTags.SITE_TITLE).assertTextEquals("www.mozilla.org")
        node(TrackingProtectionPanelTestTags.SITE_FAVICON).assertExists()
        node(TrackingProtectionPanelTestTags.TRACKERS_COUNT).assertTextEquals("1,234")
        node(TrackingProtectionPanelTestTags.TRACKERS_COUNT_NOTE).assertTextEquals("Trackers blocked since today")
    }

    @Test
    fun `GIVEN the certificate details link is shown THEN it replaces the connection security row`() {
        setContent(STATE.copy(showCertificateDetailsLink = true))

        node(TrackingProtectionPanelTestTags.SECURE_CONNECTION_LINK)
            .assertTextEquals(testContext.getString(R.string.connection_details_secure_connection_link))
        node(TrackingProtectionPanelTestTags.SECURITY_INFO).assertDoesNotExist()
    }

    @Test
    fun `GIVEN the certificate details link is not shown THEN the connection security row is shown instead`() {
        setContent(STATE.copy(isConnectionSecure = false))

        node(TrackingProtectionPanelTestTags.SECURITY_INFO)
            .assertTextEquals(testContext.getString(R.string.insecure_connection))
        node(TrackingProtectionPanelTestTags.SECURE_CONNECTION_LINK).assertDoesNotExist()
    }

    @Test
    fun `WHEN the certificate details link is clicked THEN onConnectionClick is invoked`() {
        setContent(STATE.copy(showCertificateDetailsLink = true))

        node(TrackingProtectionPanelTestTags.SECURE_CONNECTION_LINK).performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(1, connectionClicks)
    }

    @Test
    fun `GIVEN the certificate details link is shown THEN its touch target is at least 48dp tall`() {
        setContent(STATE.copy(showCertificateDetailsLink = true))

        val touchBounds =
            node(TrackingProtectionPanelTestTags.SECURE_CONNECTION_LINK).fetchSemanticsNode().touchBoundsInRoot
        with(composeTestRule.density) { assertTrue(touchBounds.height.toDp() >= MIN_TOUCH_TARGET) }
    }

    @Test
    fun `GIVEN protection is on THEN each tracker row's touch target is at least 48dp tall`() {
        setContent(STATE)

        // The unclipped bounds, as the lower rows are partly scrolled out of the default Robolectric screen.
        TrackerCategory.entries.forEach { category ->
            assertTrue(node(category.testTag).getUnclippedBoundsInRoot().height >= MIN_TOUCH_TARGET)
        }
    }

    @Test
    fun `WHEN the connection security row is clicked THEN onConnectionClick is invoked`() {
        setContent(STATE)

        node(TrackingProtectionPanelTestTags.SECURITY_INFO).performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(1, connectionClicks)
    }

    @Test
    fun `GIVEN protection is on THEN the protection row is on and announces its state with its title`() {
        setContent(STATE)

        node(TrackingProtectionPanelTestTags.ENHANCED_TRACKING)
            .assertIsOn()
            .assertTextEquals(
                testContext.getString(R.string.enhanced_tracking_protection),
                testContext.getString(R.string.enhanced_tracking_protection_state_on),
            )
    }

    @Test
    fun `WHEN the protection row is toggled THEN onTrackingProtectionToggle is invoked with the new state`() {
        setContent(STATE)

        node(TrackingProtectionPanelTestTags.ENHANCED_TRACKING).performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(listOf(false), protectionToggles)
    }

    @Test
    fun `GIVEN protection is on THEN the heading and the tracker rows are shown with their state`() {
        setContent(STATE)

        node(TrackingProtectionPanelTestTags.TRACKERS_AND_SCRIPTS_HEADING)
            .assertTextEquals(testContext.getString(R.string.trackers_and_scripts))
            .assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
        node(TrackingProtectionPanelTestTags.ADVERTISING).assertIsOn()
        node(TrackingProtectionPanelTestTags.ANALYTICS).assertIsOn()
        node(TrackingProtectionPanelTestTags.SOCIAL).assertIsOn()
        node(TrackingProtectionPanelTestTags.CONTENT)
            .assertIsOff()
            .assertTextEquals(testContext.getString(R.string.content))
    }

    @Test
    fun `GIVEN protection is off THEN the protection row is off and the tracker rows are hidden`() {
        setContent(STATE.copy(isTrackingProtectionOn = false))

        node(TrackingProtectionPanelTestTags.ENHANCED_TRACKING)
            .assertIsOff()
            .assertTextEquals(
                testContext.getString(R.string.enhanced_tracking_protection),
                testContext.getString(R.string.enhanced_tracking_protection_state_off),
            )
        node(TrackingProtectionPanelTestTags.TRACKERS_AND_SCRIPTS_HEADING).assertDoesNotExist()
        TrackerCategory.entries.forEach { node(it.testTag).assertDoesNotExist() }
        node(TrackingProtectionPanelTestTags.TRACKERS_COUNT).assertExists()
    }

    @Test
    fun `WHEN a tracker row is toggled THEN onTrackerToggle is invoked with its category and new state`() {
        setContent(STATE)

        node(TrackingProtectionPanelTestTags.ADVERTISING).performSemanticsAction(SemanticsActions.OnClick)
        node(TrackingProtectionPanelTestTags.CONTENT).performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(listOf(TrackerCategory.ADVERTISING to false, TrackerCategory.CONTENT to true), trackerToggles)
    }

    private fun node(tag: String) = composeTestRule.onNodeWithTag(tag)

    private companion object {
        val MIN_TOUCH_TARGET = 48.dp

        val STATE =
            TrackingProtectionPanelUiState(
                host = "www.mozilla.org",
                showCertificateDetailsLink = false,
                isConnectionSecure = true,
                isTrackingProtectionOn = true,
                blockedTrackers = setOf(TrackerCategory.ADVERTISING, TrackerCategory.ANALYTICS, TrackerCategory.SOCIAL),
                trackersCount = "1,234",
                trackersCountNote = "Trackers blocked since today",
            )
    }
}
