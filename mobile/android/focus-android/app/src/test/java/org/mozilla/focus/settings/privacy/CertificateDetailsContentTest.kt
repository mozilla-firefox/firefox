/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import androidx.compose.ui.unit.width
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
class CertificateDetailsContentTest {

    @get:Rule val composeTestRule = createComposeRule()

    private var backClicks = 0

    private fun setContent(state: CertificateDetailsUiState) {
        composeTestRule.setContent {
            FocusTheme { CertificateDetailsContent(state = state, onBackClick = { backClicks++ }) }
        }
    }

    @Test
    fun `WHEN the content is shown THEN the host and the secure connection title are headings`() {
        setContent(FULL_STATE)

        composeTestRule
            .onNodeWithTag(CertificateDetailsTestTags.SITE_HOST)
            .assertTextEquals("www.mozilla.org")
            .assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
        composeTestRule
            .onNodeWithTag(CertificateDetailsTestTags.SECURE_CONNECTION_TITLE)
            .assertTextEquals(testContext.getString(R.string.certificate_details_secure_connection_title))
            .assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
    }

    @Test
    fun `WHEN the content is shown THEN who the certificate was issued to and verified by is shown`() {
        setContent(FULL_STATE)

        assertValue(CertificateDetailsTestTags.ISSUED_TO_ORGANIZATION, "Mozilla Corporation")
        assertValue(CertificateDetailsTestTags.ISSUED_TO_LOCALITY, "San Francisco")
        assertValue(CertificateDetailsTestTags.ISSUED_TO_COUNTRY, "United States")
        assertValue(CertificateDetailsTestTags.VERIFIED_BY_ISSUER, "R13")
    }

    @Test
    fun `WHEN the content is shown THEN each section is read as one group with its label`() {
        setContent(FULL_STATE)

        composeTestRule
            .onNodeWithTag(CertificateDetailsTestTags.ISSUED_TO)
            .assertTextEquals(
                testContext.getString(R.string.certificate_details_issued_to_label),
                "Mozilla Corporation",
                "San Francisco",
                "United States",
            )
        composeTestRule
            .onNodeWithTag(CertificateDetailsTestTags.VERIFIED_BY)
            .assertTextEquals(testContext.getString(R.string.certificate_details_verified_by_label), "R13")
    }

    @Test
    fun `GIVEN only an organization THEN the locality and country are hidden`() {
        setContent(CertificateDetailsUiState(host = "www.mozilla.org", issuedToOrganization = "www.mozilla.org"))

        assertValue(CertificateDetailsTestTags.ISSUED_TO_ORGANIZATION, "www.mozilla.org")
        assertDoesNotExist(CertificateDetailsTestTags.ISSUED_TO_LOCALITY)
        assertDoesNotExist(CertificateDetailsTestTags.ISSUED_TO_COUNTRY)
        assertDoesNotExist(CertificateDetailsTestTags.VERIFIED_BY)
    }

    @Test
    fun `GIVEN no subject or issuer names THEN the issued to and verified by sections are hidden`() {
        setContent(CertificateDetailsUiState(host = "www.mozilla.org"))

        assertDoesNotExist(CertificateDetailsTestTags.ISSUED_TO)
        assertDoesNotExist(CertificateDetailsTestTags.VERIFIED_BY)
    }

    @Test
    fun `GIVEN no QWAC THEN the QWAC statement and the trust mark are hidden`() {
        setContent(FULL_STATE)

        assertDoesNotExist(CertificateDetailsTestTags.QWAC_STATEMENT)
        assertDoesNotExist(CertificateDetailsTestTags.EU_TRUST_MARK)
    }

    @Test
    fun `GIVEN a QWAC THEN the QWAC statement and the labelled trust mark of at least 64 pixels are shown`() {
        setContent(FULL_STATE.copy(isQwac = true))

        composeTestRule
            .onNodeWithTag(CertificateDetailsTestTags.QWAC_STATEMENT)
            .assertTextEquals(testContext.getString(R.string.qualified_text))
        val trustMark =
            composeTestRule
                .onNodeWithTag(CertificateDetailsTestTags.EU_TRUST_MARK)
                .assertContentDescriptionEquals(
                    testContext.getString(R.string.certificate_details_eu_trust_mark_content_description)
                )
        assertTrue(trustMark.fetchSemanticsNode().size.width >= 64)
    }

    @Test
    fun `GIVEN only an issuer THEN no space is added above who verified it`() {
        setContent(CertificateDetailsUiState(host = "www.mozilla.org", issuer = "R13"))

        val card = bounds(CertificateDetailsTestTags.CERTIFICATE_CARD)
        val verifiedBy = bounds(CertificateDetailsTestTags.VERIFIED_BY)
        assertEquals(CARD_VERTICAL_PADDING.value, (verifiedBy.top - card.top).value, DP_TOLERANCE)
    }

    @Test
    fun `GIVEN a subject and an issuer THEN who verified it is spaced from who it was issued to`() {
        setContent(FULL_STATE)

        val issuedTo = bounds(CertificateDetailsTestTags.ISSUED_TO)
        val verifiedBy = bounds(CertificateDetailsTestTags.VERIFIED_BY)
        assertEquals(SECTION_SPACING.value, (verifiedBy.top - issuedTo.bottom).value, DP_TOLERANCE)
    }

    @Test
    fun `GIVEN a QWAC and an issuer THEN the QWAC statement is spaced from who verified it`() {
        setContent(FULL_STATE.copy(isQwac = true))

        val verifiedBy = bounds(CertificateDetailsTestTags.VERIFIED_BY)
        val statement = bounds(CertificateDetailsTestTags.QWAC_STATEMENT)
        assertEquals(SECTION_SPACING.value, (statement.top - verifiedBy.bottom).value, DP_TOLERANCE)
    }

    @Test
    fun `GIVEN no QWAC THEN the drag handle has the default space under it`() {
        setContent(FULL_STATE)

        assertEquals(
            DRAG_HANDLE_HEIGHT.value + 5f,
            bounds(PanelDragHandleTestTags.DRAG_HANDLE).height.value,
            DP_TOLERANCE,
        )
    }

    @Test
    fun `GIVEN a QWAC THEN the drag handle has more space under it`() {
        setContent(FULL_STATE.copy(isQwac = true))

        assertEquals(
            DRAG_HANDLE_HEIGHT.value + 16f,
            bounds(PanelDragHandleTestTags.DRAG_HANDLE).height.value,
            DP_TOLERANCE,
        )
    }

    @Test
    fun `WHEN the back button is clicked THEN onBackClick is invoked`() {
        setContent(FULL_STATE)

        composeTestRule
            .onNodeWithTag(CertificateDetailsTestTags.DETAILS_BACK)
            .assertContentDescriptionEquals(testContext.getString(R.string.go_back))
            .performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(1, backClicks)
    }

    @Test
    fun `THEN the back button is 48dp`() {
        setContent(FULL_STATE)

        val back = bounds(CertificateDetailsTestTags.DETAILS_BACK)
        assertEquals(48f, back.width.value, DP_TOLERANCE)
        assertEquals(48f, back.height.value, DP_TOLERANCE)
    }

    private fun assertValue(tag: String, text: String) {
        composeTestRule.onNodeWithTag(tag, useUnmergedTree = true).assertTextEquals(text)
    }

    private fun assertDoesNotExist(tag: String) {
        composeTestRule.onNodeWithTag(tag, useUnmergedTree = true).assertDoesNotExist()
    }

    private fun bounds(tag: String) =
        composeTestRule.onNodeWithTag(tag, useUnmergedTree = true).getUnclippedBoundsInRoot()

    private companion object {
        const val DP_TOLERANCE = 0.5f
        val CARD_VERTICAL_PADDING = 12.dp
        val SECTION_SPACING = 16.dp

        // The space above the drag handle bar and the bar itself.
        val DRAG_HANDLE_HEIGHT = 12.dp

        val FULL_STATE =
            CertificateDetailsUiState(
                host = "www.mozilla.org",
                issuedToOrganization = "Mozilla Corporation",
                issuedToLocality = "San Francisco",
                issuedToCountry = "United States",
                issuer = "R13",
            )
    }
}
