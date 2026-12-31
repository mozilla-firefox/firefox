/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import android.content.res.Configuration
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mozilla.components.compose.base.button.IconButton
import mozilla.components.support.utils.R as supportUtilsR
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

private const val DARK_BACKGROUND_LUMINANCE = 0.5f

// The design shows the EU trust mark 58dp wide, which with its aspect ratio is 85dp high. It must also be displayed at
// least 64 pixels wide and 85 pixels high, as required by Commission Implementing Regulation (EU) 2015/806, so on low
// density screens it is widened to 64 pixels, which keeps it more than 85 pixels high.
private const val EU_TRUST_MARK_WIDTH_DP = 58
private const val EU_TRUST_MARK_MIN_WIDTH_PX = 64

private val HeaderMinHeight = 56.dp
private val BackButtonSize = 48.dp
private val BackButtonStartOffset = 12.dp
private val CardCornerRadius = 16.dp
private val CardVerticalPadding = 12.dp
private val SectionSpacing = 16.dp

private val HostTextStyle = TextStyle(fontSize = 16.sp, platformStyle = PlatformTextStyle(includeFontPadding = true))

/**
 * State of the certificate details panel.
 *
 * @property host The host of the current website.
 * @property issuedToOrganization The organization the certificate was issued to, or its common name.
 * @property issuedToLocality The locality of the organization the certificate was issued to.
 * @property issuedToCountry The country of the organization the certificate was issued to.
 * @property issuer The name of who verified the certificate.
 * @property isQwac Whether the certificate is a Qualified Website Authentication Certificate (QWAC).
 */
@Immutable
data class CertificateDetailsUiState(
    val host: String,
    val issuedToOrganization: String? = null,
    val issuedToLocality: String? = null,
    val issuedToCountry: String? = null,
    val issuer: String? = null,
    val isQwac: Boolean = false,
)

/** Test tags of the certificate details panel, matching the ids of the views they replace. */
object CertificateDetailsTestTags {
    const val DETAILS_BACK = "details_back"
    const val SITE_HOST = "site_host"
    const val SECURE_CONNECTION_TITLE = "secure_connection_title"
    const val CERTIFICATE_CARD = "certificate_card"
    const val ISSUED_TO = "issued_to"
    const val ISSUED_TO_ORGANIZATION = "issued_to_organization"
    const val ISSUED_TO_LOCALITY = "issued_to_locality"
    const val ISSUED_TO_COUNTRY = "issued_to_country"
    const val VERIFIED_BY = "verified_by"
    const val VERIFIED_BY_ISSUER = "verified_by_issuer"
    const val QWAC_STATEMENT = "qwac_statement"
    const val EU_TRUST_MARK = "eu_trust_mark"
}

/**
 * Content of the panel that shows who the current website's certificate was issued to and who verified it, and, for a
 * Qualified Website Authentication Certificate (QWAC), the QWAC statement and the EU trust mark.
 *
 * @param state The certificate details to show.
 * @param onBackClick Invoked when the back button is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the content.
 */
@Composable
fun CertificateDetailsContent(
    state: CertificateDetailsUiState,
    onBackClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .semantics { testTagsAsResourceId = true }
                .padding(
                    start = focusDimensions.paddingDefault,
                    end = focusDimensions.paddingDefault,
                    bottom = focusDimensions.paddingLarge,
                )
    ) {
        PanelDragHandle(isQwac = state.isQwac)
        CertificateDetailsHeader(host = state.host, onBackClick = onBackClick)
        Text(
            text = stringResource(R.string.certificate_details_secure_connection_title),
            color = colorResource(R.color.accentBright),
            style = PanelTitleTextStyle,
            fontWeight = FontWeight.Bold,
            modifier =
                Modifier.fillMaxWidth()
                    .padding(vertical = focusDimensions.paddingSmall)
                    .semantics { heading() }
                    .testTag(CertificateDetailsTestTags.SECURE_CONNECTION_TITLE),
        )
        CertificateCard(state = state)
    }
}

@Composable
private fun CertificateDetailsHeader(host: String, onBackClick: () -> Unit) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().padding(top = focusDimensions.paddingSmall).heightIn(min = HeaderMinHeight),
    ) {
        IconButton(
            onClick = onBackClick,
            contentDescription = stringResource(R.string.go_back),
            modifier =
                Modifier.withStartOffset(BackButtonStartOffset)
                    .size(BackButtonSize)
                    .testTag(CertificateDetailsTestTags.DETAILS_BACK),
        ) {
            Icon(
                painter = painterResource(iconsR.drawable.mozac_ic_back_24),
                contentDescription = null,
                tint = colorResource(R.color.primaryText),
            )
        }
        Text(
            text = host,
            color = colorResource(R.color.primaryText),
            style = HostTextStyle,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier =
                Modifier.padding(start = focusDimensions.paddingTiny)
                    .weight(1f)
                    .semantics { heading() }
                    .testTag(CertificateDetailsTestTags.SITE_HOST),
        )
    }
}

/**
 * Moves the element towards the start by [offset] and lets the following elements take that space, like a negative
 * start margin.
 */
private fun Modifier.withStartOffset(offset: Dp): Modifier = layout { measurable, constraints ->
    val placeable = measurable.measure(constraints)
    val offsetPx = offset.roundToPx()
    layout((placeable.width - offsetPx).coerceAtLeast(0), placeable.height) { placeable.placeRelative(-offsetPx, 0) }
}

@Composable
private fun CertificateCard(state: CertificateDetailsUiState) {
    val cardColor = colorResource(R.color.certificate_details_card_background)
    Column(
        modifier =
            Modifier.fillMaxWidth()
                .testTag(CertificateDetailsTestTags.CERTIFICATE_CARD)
                .background(color = cardColor, shape = RoundedCornerShape(CardCornerRadius))
                .padding(horizontal = focusDimensions.paddingDefault, vertical = CardVerticalPadding),
        verticalArrangement = Arrangement.spacedBy(SectionSpacing),
    ) {
        if (state.hasIssuedTo) {
            IssuedToSection(state)
        }
        if (state.issuer != null || state.isQwac) {
            Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.weight(1f)) {
                    state.issuer?.let { VerifiedBySection(it) }
                    if (state.isQwac) {
                        QwacStatement(spaced = state.issuer != null)
                    }
                }
                if (state.isQwac) {
                    EuTrustMark(
                        cardColor = cardColor,
                        modifier = Modifier.padding(start = focusDimensions.paddingDefault),
                    )
                }
            }
        }
    }
}

private val CertificateDetailsUiState.hasIssuedTo: Boolean
    get() = issuedToOrganization != null || issuedToLocality != null || issuedToCountry != null

@Composable
private fun IssuedToSection(state: CertificateDetailsUiState) {
    CertificateSection(
        label = stringResource(R.string.certificate_details_issued_to_label),
        testTag = CertificateDetailsTestTags.ISSUED_TO,
    ) {
        SectionValue(state.issuedToOrganization, CertificateDetailsTestTags.ISSUED_TO_ORGANIZATION, bold = true)
        SectionValue(state.issuedToLocality, CertificateDetailsTestTags.ISSUED_TO_LOCALITY)
        SectionValue(state.issuedToCountry, CertificateDetailsTestTags.ISSUED_TO_COUNTRY)
    }
}

@Composable
private fun VerifiedBySection(issuer: String) {
    CertificateSection(
        label = stringResource(R.string.certificate_details_verified_by_label),
        testTag = CertificateDetailsTestTags.VERIFIED_BY,
    ) {
        SectionValue(issuer, CertificateDetailsTestTags.VERIFIED_BY_ISSUER)
    }
}

@Composable
private fun QwacStatement(spaced: Boolean) {
    Text(
        text = stringResource(R.string.qualified_text),
        color = colorResource(R.color.primaryText),
        style = PanelTitleTextStyle,
        modifier =
            Modifier.padding(top = if (spaced) SectionSpacing else 0.dp)
                .fillMaxWidth()
                .testTag(CertificateDetailsTestTags.QWAC_STATEMENT),
    )
}

@Composable
private fun CertificateSection(
    label: String,
    testTag: String,
    modifier: Modifier = Modifier,
    values: @Composable ColumnScope.() -> Unit,
) {
    Column(modifier = modifier.fillMaxWidth().semantics(mergeDescendants = true) {}.testTag(testTag)) {
        Text(
            text = label,
            color = colorResource(R.color.secondaryText),
            style = PanelSubtitleTextStyle,
            modifier = Modifier.fillMaxWidth().padding(bottom = focusDimensions.paddingTiny),
        )
        values()
    }
}

@Composable
private fun SectionValue(value: String?, testTag: String, bold: Boolean = false) {
    if (value != null) {
        Text(
            text = value,
            color = colorResource(R.color.primaryText),
            style = PanelTitleTextStyle,
            fontWeight = if (bold) FontWeight.Bold else null,
            modifier = Modifier.fillMaxWidth().testTag(testTag),
        )
    }
}

@Composable
private fun EuTrustMark(cardColor: Color, modifier: Modifier = Modifier) {
    val width =
        with(LocalDensity.current) {
            maxOf(EU_TRUST_MARK_WIDTH_DP.dp.roundToPx(), EU_TRUST_MARK_MIN_WIDTH_PX).toDp()
        }
    // The colors of the EU trust mark must not be altered, so the inverted asset is used on dark backgrounds instead
    // of tinting it.
    val trustMark =
        if (cardColor.luminance() < DARK_BACKGROUND_LUMINANCE) {
            supportUtilsR.drawable.eu_trust_mark_inverted
        } else {
            supportUtilsR.drawable.eu_trust_mark
        }
    Image(
        painter = painterResource(trustMark),
        contentDescription = stringResource(R.string.certificate_details_eu_trust_mark_content_description),
        contentScale = ContentScale.FillWidth,
        modifier = modifier.width(width).testTag(CertificateDetailsTestTags.EU_TRUST_MARK),
    )
}

@Preview(name = "light theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "dark theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun CertificateDetailsContentPreview() {
    CertificateDetailsContentSample(
        CertificateDetailsUiState(
            host = "www.mozilla.org",
            issuedToOrganization = "Mozilla Corporation",
            issuedToLocality = "San Francisco",
            issuedToCountry = "United States",
            issuer = "Let's Encrypt",
        )
    )
}

@Preview(name = "QWAC light theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "QWAC dark theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun CertificateDetailsContentQwacPreview() {
    CertificateDetailsContentSample(
        CertificateDetailsUiState(
            host = "eidas.ec.europa.eu",
            issuedToOrganization = "The European Commission",
            issuedToLocality = "Brussels",
            issuedToCountry = "Belgium",
            issuer = "Qualified Issuer",
            isQwac = true,
        )
    )
}

@Composable
private fun CertificateDetailsContentSample(state: CertificateDetailsUiState) {
    FocusTheme {
        CertificateDetailsContent(
            state = state,
            onBackClick = {},
            modifier = Modifier.background(colorResource(R.color.modal_background)),
        )
    }
}
