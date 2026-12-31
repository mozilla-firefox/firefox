/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import android.content.res.Configuration
import androidx.annotation.StringRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.rememberNestedScrollInteropConnection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.ui.preferences.switchPreferenceColors
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions
import org.mozilla.focus.ui.theme.metropolis

private const val LINK_MAX_WIDTH_FRACTION = 0.67f

private val FaviconSize = 24.dp
private val TitleStartSpacing = 20.dp
private val ConnectionRowTopSpacing = 28.dp
private val ConnectionRowIconSpacing = 20.dp
private val ProtectionRowMinHeight = 48.dp
private val ProtectionTextStartSpacing = 20.dp
private val ProtectionTextEndSpacing = 12.dp
private val HeadingTopSpacing = 18.dp
private val TrackerRowTopSpacing = 20.dp

// Part of the space above each tracker row belongs to the row, so that its touch target is 48dp tall without moving it.
private val TrackerRowTouchPadding = 16.dp
private val TrackersNoteTopSpacing = 2.dp

private val SiteTitleTextStyle = PanelTitleTextStyle.copy(lineBreak = LineBreak.Simple)
private val HeadingTextStyle =
    TextStyle(
        fontFamily = metropolis,
        fontSize = 16.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 0.03.em,
        platformStyle = PlatformTextStyle(includeFontPadding = true),
    )
private val TrackersCountTextStyle =
    TextStyle(
        fontFamily = metropolis,
        fontSize = 20.sp,
        fontWeight = FontWeight.Bold,
        platformStyle = PlatformTextStyle(includeFontPadding = true),
    )

/**
 * A category of trackers that can be blocked from the tracking protection panel.
 *
 * @property title The name of the category.
 * @property testTag The test tag of the category's switch row.
 */
enum class TrackerCategory(@param:StringRes val title: Int, val testTag: String) {
    ADVERTISING(R.string.advertising, TrackingProtectionPanelTestTags.ADVERTISING),
    ANALYTICS(R.string.analytics, TrackingProtectionPanelTestTags.ANALYTICS),
    SOCIAL(R.string.social, TrackingProtectionPanelTestTags.SOCIAL),
    CONTENT(R.string.content, TrackingProtectionPanelTestTags.CONTENT),
}

/**
 * State of the tracking protection panel.
 *
 * @property host The host of the current website.
 * @property showCertificateDetailsLink Whether the header shows a "Secure connection" link to the certificate details,
 *   instead of the connection security row.
 * @property isConnectionSecure Whether the connection to the current website is secure.
 * @property isTrackingProtectionOn Whether tracking protection is on for the current website.
 * @property blockedTrackers The tracker categories that are blocked.
 * @property trackersCount The formatted number of trackers blocked since the app was installed.
 * @property trackersCountNote The note saying since when the trackers have been counted.
 * @property isQwac Whether the current website presents a Qualified Website Authentication Certificate (QWAC).
 */
@Immutable
data class TrackingProtectionPanelUiState(
    val host: String,
    val showCertificateDetailsLink: Boolean,
    val isConnectionSecure: Boolean,
    val isTrackingProtectionOn: Boolean,
    val blockedTrackers: Set<TrackerCategory>,
    val trackersCount: String,
    val trackersCountNote: String,
    val isQwac: Boolean = false,
)

/** Test tags of the tracking protection panel, matching the ids of the views they replace. */
object TrackingProtectionPanelTestTags {
    const val SITE_FAVICON = "site_favicon"
    const val SITE_TITLE = "site_title"
    const val SECURE_CONNECTION_LINK = "secure_connection_link"
    const val SECURITY_INFO = "security_info"
    const val ENHANCED_TRACKING = "enhanced_tracking"
    const val TRACKERS_AND_SCRIPTS_HEADING = "trackers_and_scripts_heading"
    const val ADVERTISING = "advertising"
    const val ANALYTICS = "analytics"
    const val SOCIAL = "social"
    const val CONTENT = "content"
    const val TRACKERS_COUNT = "trackers_count"
    const val TRACKERS_COUNT_NOTE = "trackers_count_note"
}

/**
 * Content of the panel that shows the tracking protection state and settings for the current website.
 *
 * @param state The website, connection and tracking protection details to show.
 * @param onConnectionClick Invoked when the "Secure connection" link or the connection security row is clicked.
 * @param onTrackingProtectionToggle Invoked with the new state when tracking protection is toggled.
 * @param onTrackerToggle Invoked with the category and whether it should be blocked when a tracker switch is toggled.
 * @param modifier Optional [Modifier] to be applied to the root of the content.
 * @param favicon The favicon of the website, drawn in a 24dp box. It is decorative, so it should have no content
 *   description.
 */
@Composable
fun TrackingProtectionPanelContent(
    state: TrackingProtectionPanelUiState,
    onConnectionClick: () -> Unit,
    onTrackingProtectionToggle: (Boolean) -> Unit,
    onTrackerToggle: (TrackerCategory, Boolean) -> Unit,
    modifier: Modifier = Modifier,
    favicon: @Composable () -> Unit = {},
) {
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .semantics { testTagsAsResourceId = true }
                .nestedScroll(rememberNestedScrollInteropConnection())
                .verticalScroll(rememberScrollState())
    ) {
        PanelDragHandle(isQwac = state.isQwac)
        Column(modifier = Modifier.fillMaxWidth().padding(focusDimensions.paddingDefault)) {
            PanelHeader(state = state, onConnectionClick = onConnectionClick, favicon = favicon)
            if (!state.showCertificateDetailsLink) {
                ConnectionSecurityRow(
                    isConnectionSecure = state.isConnectionSecure,
                    onClick = onConnectionClick,
                    modifier = Modifier.padding(top = ConnectionRowTopSpacing),
                )
            }
            val protectionRowTopSpacing =
                if (state.showCertificateDetailsLink) ConnectionRowTopSpacing else focusDimensions.paddingDefault
            TrackingProtectionRow(
                isOn = state.isTrackingProtectionOn,
                onToggle = onTrackingProtectionToggle,
                modifier = Modifier.padding(top = protectionRowTopSpacing),
            )
            if (state.isTrackingProtectionOn) {
                TrackerSwitches(blockedTrackers = state.blockedTrackers, onTrackerToggle = onTrackerToggle)
            }
            TrackersCount(count = state.trackersCount, note = state.trackersCountNote)
        }
    }
}

@Composable
private fun PanelHeader(
    state: TrackingProtectionPanelUiState,
    onConnectionClick: () -> Unit,
    favicon: @Composable () -> Unit,
) {
    BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
        // The link takes at most two thirds of the row, so that the host stays visible.
        val linkMaxWidth = (maxWidth * LINK_MAX_WIDTH_FRACTION - focusDimensions.paddingSmall).coerceAtLeast(0.dp)
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            Box(modifier = Modifier.size(FaviconSize).testTag(TrackingProtectionPanelTestTags.SITE_FAVICON)) {
                favicon()
            }
            Text(
                text = state.host,
                color = colorResource(R.color.primaryText),
                style = SiteTitleTextStyle,
                modifier =
                    Modifier.weight(1f)
                        .padding(start = TitleStartSpacing)
                        .testTag(TrackingProtectionPanelTestTags.SITE_TITLE),
            )
            if (state.showCertificateDetailsLink) {
                SecureConnectionLink(
                    onClick = onConnectionClick,
                    modifier = Modifier.padding(start = focusDimensions.paddingSmall).widthIn(max = linkMaxWidth),
                )
            }
        }
    }
}

@Composable
private fun SecureConnectionLink(onClick: () -> Unit, modifier: Modifier = Modifier) {
    val color = colorResource(R.color.secondaryText)
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier =
            modifier
                .clickable(
                    onClickLabel = stringResource(R.string.connection_details_view_certificate_details),
                    role = Role.Button,
                    onClick = onClick,
                )
                .testTag(TrackingProtectionPanelTestTags.SECURE_CONNECTION_LINK)
                .padding(horizontal = focusDimensions.paddingTiny),
    ) {
        Icon(painter = painterResource(iconsR.drawable.mozac_ic_lock_16), contentDescription = null, tint = color)
        Text(
            text = stringResource(R.string.connection_details_secure_connection_link),
            color = color,
            style = PanelTitleTextStyle,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f, fill = false).padding(horizontal = focusDimensions.paddingTiny),
        )
        Icon(
            painter = painterResource(iconsR.drawable.mozac_ic_chevron_right_16),
            contentDescription = null,
            tint = color,
        )
    }
}

@Composable
private fun ConnectionSecurityRow(isConnectionSecure: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val icon = if (isConnectionSecure) iconsR.drawable.mozac_ic_lock_24 else iconsR.drawable.mozac_ic_warning_fill_24
    val text = if (isConnectionSecure) R.string.secure_connection else R.string.insecure_connection
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier =
            modifier.fillMaxWidth().clickable(onClick = onClick).testTag(TrackingProtectionPanelTestTags.SECURITY_INFO),
    ) {
        Image(painter = painterResource(icon), contentDescription = null)
        Text(
            text = stringResource(text),
            color = colorResource(R.color.primaryText),
            style = PanelTitleTextStyle,
            modifier = Modifier.weight(1f).padding(horizontal = ConnectionRowIconSpacing),
        )
        Image(painter = painterResource(iconsR.drawable.mozac_ic_chevron_right_24), contentDescription = null)
    }
}

@Composable
private fun TrackingProtectionRow(isOn: Boolean, onToggle: (Boolean) -> Unit, modifier: Modifier = Modifier) {
    val icon = if (isOn) iconsR.drawable.mozac_ic_shield_24 else iconsR.drawable.mozac_ic_shield_slash_24
    val description =
        if (isOn) R.string.enhanced_tracking_protection_state_on else R.string.enhanced_tracking_protection_state_off
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = ProtectionRowMinHeight)
                .toggleable(value = isOn, role = Role.Switch, onValueChange = onToggle)
                .testTag(TrackingProtectionPanelTestTags.ENHANCED_TRACKING),
    ) {
        Image(painter = painterResource(icon), contentDescription = null)
        Column(
            modifier =
                Modifier.weight(1f)
                    .padding(
                        start = ProtectionTextStartSpacing,
                        end = ProtectionTextEndSpacing,
                        top = focusDimensions.paddingTiny,
                        bottom = focusDimensions.paddingTiny,
                    )
        ) {
            Text(
                text = stringResource(R.string.enhanced_tracking_protection),
                color = colorResource(R.color.primaryText),
                style = PanelTitleTextStyle,
            )
            Text(
                text = stringResource(description),
                color = colorResource(R.color.disabled),
                style = PanelSubtitleTextStyle,
            )
        }
        Switch(checked = isOn, onCheckedChange = null, colors = switchPreferenceColors())
    }
}

@Composable
private fun TrackerSwitches(
    blockedTrackers: Set<TrackerCategory>,
    onTrackerToggle: (TrackerCategory, Boolean) -> Unit,
) {
    Text(
        text = stringResource(R.string.trackers_and_scripts),
        color = colorResource(R.color.primaryText),
        style = HeadingTextStyle,
        modifier =
            Modifier.fillMaxWidth()
                .padding(top = HeadingTopSpacing)
                .semantics { heading() }
                .testTag(TrackingProtectionPanelTestTags.TRACKERS_AND_SCRIPTS_HEADING),
    )
    TrackerCategory.entries.forEach { category ->
        TrackerSwitchRow(
            category = category,
            isBlocked = category in blockedTrackers,
            onToggle = { onTrackerToggle(category, it) },
        )
    }
}

@Composable
private fun TrackerSwitchRow(category: TrackerCategory, isBlocked: Boolean, onToggle: (Boolean) -> Unit) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier =
            Modifier.fillMaxWidth()
                .padding(top = TrackerRowTopSpacing - TrackerRowTouchPadding)
                .toggleable(value = isBlocked, role = Role.Switch, onValueChange = onToggle)
                .testTag(category.testTag)
                .padding(top = TrackerRowTouchPadding),
    ) {
        Text(
            text = stringResource(category.title),
            color = colorResource(R.color.primaryText),
            style = PanelTitleTextStyle,
            modifier = Modifier.weight(1f),
        )
        Switch(checked = isBlocked, onCheckedChange = null, colors = switchPreferenceColors())
    }
}

@Composable
private fun TrackersCount(count: String, note: String) {
    Text(
        text = count,
        color = colorResource(R.color.primaryText),
        style = TrackersCountTextStyle,
        modifier =
            Modifier.fillMaxWidth()
                .padding(top = TrackerRowTopSpacing)
                .testTag(TrackingProtectionPanelTestTags.TRACKERS_COUNT),
    )
    Text(
        text = note,
        color = colorResource(R.color.disabled),
        style = PanelSubtitleTextStyle,
        modifier =
            Modifier.fillMaxWidth()
                .padding(top = TrackersNoteTopSpacing)
                .testTag(TrackingProtectionPanelTestTags.TRACKERS_COUNT_NOTE),
    )
}

@Preview(name = "certificate link light theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "certificate link dark theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun TrackingProtectionPanelContentLinkPreview() {
    TrackingProtectionPanelContentSample(SAMPLE_STATE)
}

@Preview(name = "connection row light theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "connection row dark theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun TrackingProtectionPanelContentConnectionRowPreview() {
    TrackingProtectionPanelContentSample(SAMPLE_STATE.copy(showCertificateDetailsLink = false))
}

@Preview(name = "protection off light theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "protection off dark theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun TrackingProtectionPanelContentOffPreview() {
    TrackingProtectionPanelContentSample(
        SAMPLE_STATE.copy(
            host = "example.com",
            showCertificateDetailsLink = false,
            isConnectionSecure = false,
            isTrackingProtectionOn = false,
        )
    )
}

@Composable
private fun TrackingProtectionPanelContentSample(state: TrackingProtectionPanelUiState) {
    FocusTheme {
        TrackingProtectionPanelContent(
            state = state,
            onConnectionClick = {},
            onTrackingProtectionToggle = {},
            onTrackerToggle = { _, _ -> },
            modifier = Modifier.background(colorResource(R.color.modal_background)),
            favicon = {
                Image(painter = painterResource(iconsR.drawable.mozac_ic_globe_24), contentDescription = null)
            },
        )
    }
}

private val SAMPLE_STATE =
    TrackingProtectionPanelUiState(
        host = "www.mozilla.org",
        showCertificateDetailsLink = true,
        isConnectionSecure = true,
        isTrackingProtectionOn = true,
        blockedTrackers = setOf(TrackerCategory.ADVERTISING, TrackerCategory.ANALYTICS, TrackerCategory.SOCIAL),
        trackersCount = "1,234",
        trackersCountNote = "Trackers blocked since Jan 1, 2026",
    )
