/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import android.os.Looper
import androidx.appcompat.view.ContextThemeWrapper
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import java.security.cert.X509Certificate
import javax.security.auth.x500.X500Principal
import mozilla.components.concept.engine.EngineSession
import mozilla.components.support.test.any
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.support.test.whenever
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.mock
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class CertificateDetailsPanelTest {

    @get:Rule val composeTestRule = createEmptyComposeRule()

    private val context = ContextThemeWrapper(testContext, R.style.AppTheme)

    private val certificate =
        createCertificate(
            subject = "CN=www.mozilla.org, O=Mozilla Corporation, L=San Francisco, C=US",
            issuer = "CN=R13",
        )

    @Test
    fun `GIVEN a website without a QWAC THEN who the certificate was issued to and verified by is shown without the trust mark`() {
        createPanel(qwac = null)

        node(CertificateDetailsTestTags.SITE_HOST).assertTextEquals("www.mozilla.org").assert(isHeading)
        node(CertificateDetailsTestTags.SECURE_CONNECTION_TITLE).assert(isHeading)
        node(CertificateDetailsTestTags.ISSUED_TO_ORGANIZATION).assertTextEquals("Mozilla Corporation")
        node(CertificateDetailsTestTags.ISSUED_TO_LOCALITY).assertTextEquals("San Francisco")
        node(CertificateDetailsTestTags.ISSUED_TO_COUNTRY).assertTextEquals("United States")
        node(CertificateDetailsTestTags.VERIFIED_BY_ISSUER).assertTextEquals("R13")
        node(CertificateDetailsTestTags.QWAC_STATEMENT).assertDoesNotExist()
        node(CertificateDetailsTestTags.EU_TRUST_MARK).assertDoesNotExist()
    }

    @Test
    fun `GIVEN a website with a QWAC THEN the QWAC details, the QWAC statement and the trust mark are shown`() {
        val qwac =
            createCertificate(
                subject = "CN=eidas.ec.europa.eu, O=The European Commission, L=Brussels, C=BE",
                issuer = "CN=Qualified CA, O=Qualified Issuer",
            )

        createPanel(qwac = qwac)

        node(CertificateDetailsTestTags.ISSUED_TO_ORGANIZATION).assertTextEquals("The European Commission")
        node(CertificateDetailsTestTags.VERIFIED_BY_ISSUER).assertTextEquals("Qualified Issuer")
        node(CertificateDetailsTestTags.QWAC_STATEMENT).assertExists()
        node(CertificateDetailsTestTags.EU_TRUST_MARK).assertExists()
    }

    @Test
    fun `GIVEN a certificate with only a common name THEN the common name is shown as who it was issued to`() {
        createPanel(certificate = createCertificate(subject = "CN=www.mozilla.org", issuer = "CN=R13"), qwac = null)

        node(CertificateDetailsTestTags.ISSUED_TO_ORGANIZATION).assertTextEquals("www.mozilla.org")
        node(CertificateDetailsTestTags.ISSUED_TO_LOCALITY).assertDoesNotExist()
        node(CertificateDetailsTestTags.ISSUED_TO_COUNTRY).assertDoesNotExist()
    }

    @Test
    fun `GIVEN a certificate without subject or issuer names THEN the issued to and verified by sections are hidden`() {
        createPanel(certificate = createCertificate(subject = "DC=example", issuer = "DC=example"), qwac = null)

        node(CertificateDetailsTestTags.ISSUED_TO).assertDoesNotExist()
        node(CertificateDetailsTestTags.VERIFIED_BY).assertDoesNotExist()
    }

    @Test
    fun `GIVEN a website without a QWAC THEN the drag handle is shown with the default space under it`() {
        createPanel(qwac = null)

        assertEquals(dimension(R.dimen.bottom_sheet_drag_handle_bottom_margin), dragHandleBottomSpace(), DP_TOLERANCE)
    }

    @Test
    fun `GIVEN a website with a QWAC THEN the drag handle has more space under it`() {
        createPanel(qwac = certificate)

        assertEquals(
            dimension(R.dimen.bottom_sheet_drag_handle_bottom_margin_qwac),
            dragHandleBottomSpace(),
            DP_TOLERANCE,
        )
    }

    @Test
    fun `WHEN the QWAC status arrives after the panel is shown THEN the QWAC details are shown`() {
        var deliverQwac: ((X509Certificate?) -> Unit)? = null
        val engineSession = mock(EngineSession::class.java)
        doAnswer { invocation ->
                @Suppress("UNCHECKED_CAST") val callback = invocation.arguments[0] as (X509Certificate?) -> Unit
                deliverQwac = callback
                null
            }
            .`when`(engineSession)
            .qwacStatus(any())
        createPanel(qwacStatusRequest = QwacStatusRequest(engineSession))

        node(CertificateDetailsTestTags.EU_TRUST_MARK).assertDoesNotExist()
        assertEquals(dimension(R.dimen.bottom_sheet_drag_handle_bottom_margin), dragHandleBottomSpace(), DP_TOLERANCE)

        checkNotNull(deliverQwac).invoke(certificate)
        composeTestRule.waitForIdle()

        node(CertificateDetailsTestTags.QWAC_STATEMENT).assertExists()
        node(CertificateDetailsTestTags.EU_TRUST_MARK).assertExists()
        assertEquals(
            dimension(R.dimen.bottom_sheet_drag_handle_bottom_margin_qwac),
            dragHandleBottomSpace(),
            DP_TOLERANCE,
        )
    }

    @Test
    fun `GIVEN a certificate with only an issuer THEN no space is added above who verified it`() {
        createPanel(certificate = createCertificate(subject = "DC=example", issuer = "CN=R13"), qwac = null)

        node(CertificateDetailsTestTags.ISSUED_TO).assertDoesNotExist()
        val card = node(CertificateDetailsTestTags.CERTIFICATE_CARD).getUnclippedBoundsInRoot()
        val verifiedBy = node(CertificateDetailsTestTags.VERIFIED_BY).getUnclippedBoundsInRoot()
        assertEquals(CARD_VERTICAL_PADDING.value, (verifiedBy.top - card.top).value, DP_TOLERANCE)
    }

    @Test
    fun `GIVEN a certificate with a subject and an issuer THEN who verified it is spaced from who it was issued to`() {
        createPanel(qwac = null)

        val issuedTo = node(CertificateDetailsTestTags.ISSUED_TO).getUnclippedBoundsInRoot()
        val verifiedBy = node(CertificateDetailsTestTags.VERIFIED_BY).getUnclippedBoundsInRoot()
        assertEquals(SECTION_SPACING.value, (verifiedBy.top - issuedTo.bottom).value, DP_TOLERANCE)
    }

    @Test
    fun `THEN the trust mark is at least 64 pixels wide`() {
        createPanel(qwac = certificate)

        assertTrue(node(CertificateDetailsTestTags.EU_TRUST_MARK).fetchSemanticsNode().size.width >= 64)
    }

    @Test
    fun `WHEN the back button is clicked THEN the tracking protection panel is shown again`() {
        var wentBack = 0
        val panel = createPanel(qwac = null, goBack = { wentBack++ })

        node(CertificateDetailsTestTags.DETAILS_BACK).performSemanticsAction(SemanticsActions.OnClick)
        shadowOf(Looper.getMainLooper()).idle()

        assertEquals(1, wentBack)
        assertFalse(panel.isShowing)
    }

    @Test
    fun `WHEN system back is pressed THEN the tracking protection panel is shown again`() {
        var wentBack = 0
        val panel = createPanel(qwac = null, goBack = { wentBack++ })

        panel.onBackPressedDispatcher.onBackPressed()

        assertEquals(1, wentBack)
        assertFalse(panel.isShowing)
    }

    private fun createPanel(
        certificate: X509Certificate? = this.certificate,
        qwac: X509Certificate?,
        goBack: () -> Unit = {},
    ): CertificateDetailsPanel {
        val engineSession = mock(EngineSession::class.java)
        doAnswer {
                @Suppress("UNCHECKED_CAST") (it.arguments[0] as (X509Certificate?) -> Unit).invoke(qwac)
            }
            .`when`(engineSession)
            .qwacStatus(any())
        return createPanel(QwacStatusRequest(engineSession), certificate, goBack)
    }

    private fun createPanel(
        qwacStatusRequest: QwacStatusRequest,
        certificate: X509Certificate? = this.certificate,
        goBack: () -> Unit = {},
    ): CertificateDetailsPanel =
        CertificateDetailsPanel(
                context = context,
                qwacStatusRequest = qwacStatusRequest,
                tabUrl = "https://www.mozilla.org/en-US/",
                certificate = certificate,
                goBack = goBack,
            )
            .also {
                it.show()
                shadowOf(Looper.getMainLooper()).idle()
            }

    private fun node(tag: String): SemanticsNodeInteraction = composeTestRule.onNodeWithTag(tag, useUnmergedTree = true)

    private fun dimension(id: Int): Float =
        context.resources.getDimension(id) / context.resources.displayMetrics.density

    /** The space under the drag handle bar, in dp: the drag handle's height minus the bar and the space above it. */
    private fun dragHandleBottomSpace(): Float =
        (node(PanelDragHandleTestTags.DRAG_HANDLE).getUnclippedBoundsInRoot().height - DRAG_HANDLE_BAR_AND_TOP_SPACE)
            .value

    private fun createCertificate(subject: String, issuer: String): X509Certificate =
        mock(X509Certificate::class.java).also {
            whenever(it.subjectX500Principal).thenReturn(X500Principal(subject))
            whenever(it.issuerX500Principal).thenReturn(X500Principal(issuer))
        }

    private companion object {
        const val DP_TOLERANCE = 0.5f
        val CARD_VERTICAL_PADDING = 12.dp
        val SECTION_SPACING = 16.dp
        val DRAG_HANDLE_BAR_AND_TOP_SPACE: Dp = 12.dp
        val isHeading = SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
    }
}
