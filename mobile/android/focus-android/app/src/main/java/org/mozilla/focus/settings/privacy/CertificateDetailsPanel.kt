/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import android.content.Context
import android.view.View
import android.widget.FrameLayout
import androidx.activity.addCallback
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.ComposeView
import com.google.android.material.R as materialR
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog
import java.security.cert.X509Certificate
import mozilla.components.browser.state.state.SecurityInfo
import mozilla.components.support.ktx.kotlin.tryGetHostFromUrl
import mozilla.components.support.utils.hasDisplayableDetails
import mozilla.components.support.utils.issuerDisplayName
import mozilla.components.support.utils.toCertificateDetails
import mozilla.components.support.utils.toIssuedTo
import org.mozilla.focus.ui.theme.FocusTheme

/**
 * Whether the certificate details can be opened for this connection: only for secure connections with a certificate
 * that has something to show. Pages without a certificate, such as HTTP, internal pages and local files, and pages
 * whose certificate has an error, even after the user chose to proceed, show the connection security row instead.
 */
internal fun SecurityInfo.canOpenCertificateDetails(): Boolean =
    isSecure && certificate?.toCertificateDetails().hasDisplayableDetails()

/**
 * A bottom sheet panel that shows who the current website's certificate was issued to and who verified it, and, when
 * the website presents a Qualified Website Authentication Certificate (QWAC), the QWAC statement and the EU trust mark.
 *
 * @param context The [Context] used to create the panel.
 * @param qwacStatusRequest The [QwacStatusRequest] for the current website.
 * @param tabUrl The URL of the current website.
 * @param certificate The TLS certificate of the current website, or null if there is none.
 * @param goBack Invoked when the user goes back to the tracking protection panel.
 */
class CertificateDetailsPanel(
    context: Context,
    qwacStatusRequest: QwacStatusRequest,
    tabUrl: String,
    private val certificate: X509Certificate?,
    private val goBack: () -> Unit,
) : BottomSheetDialog(context) {

    private val host = tabUrl.tryGetHostFromUrl()

    private var uiState by mutableStateOf(createUiState(qwac = null))

    init {
        setContentView(
            ComposeView(context).apply {
                setContent { FocusTheme { CertificateDetailsContent(state = uiState, onBackClick = ::navigateBack) } }
            }
        )
        expandBottomSheet()

        onBackPressedDispatcher.addCallback(this) { navigateBack() }

        qwacStatusRequest.observe { qwac -> uiState = createUiState(qwac) }
    }

    private fun expandBottomSheet() {
        val bottomSheet = findViewById<View>(materialR.id.design_bottom_sheet) as FrameLayout
        BottomSheetBehavior.from(bottomSheet).state = BottomSheetBehavior.STATE_EXPANDED
    }

    private fun navigateBack() {
        goBack()
        dismiss()
    }

    private fun createUiState(qwac: X509Certificate?): CertificateDetailsUiState {
        // The QWAC can differ from the TLS certificate, such as with a 2-QWAC, and it is the one the EU trust mark
        // refers to.
        val certificateDetails = (qwac ?: certificate)?.toCertificateDetails()
        val issuedTo = certificateDetails.toIssuedTo(context.resources.configuration.locales[0])
        return CertificateDetailsUiState(
            host = host,
            issuedToOrganization = issuedTo?.organization,
            issuedToLocality = issuedTo?.locality,
            issuedToCountry = issuedTo?.country,
            issuer = certificateDetails.issuerDisplayName(),
            isQwac = qwac != null,
        )
    }
}
