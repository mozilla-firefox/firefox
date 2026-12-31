/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import android.content.Context
import android.view.View
import android.widget.FrameLayout
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import com.google.android.material.R as materialR
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog
import java.text.NumberFormat
import java.util.Locale
import mozilla.components.browser.icons.compose.Loader
import mozilla.components.browser.icons.compose.WithIcon
import mozilla.components.support.ktx.kotlin.tryGetHostFromUrl
import org.mozilla.focus.R
import org.mozilla.focus.engine.EngineSharedPreferencesListener.TrackerChanged
import org.mozilla.focus.ext.components
import org.mozilla.focus.ext.installedDate
import org.mozilla.focus.ext.settings
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.utils.Settings

/**
 * Site state passed to [TrackingProtectionPanel].
 *
 * @property tabUrl The URL of the current website.
 * @property blockedTrackersCount The number of trackers blocked since the app was installed.
 * @property isTrackingProtectionOn Whether tracking protection is on for the current website.
 * @property isConnectionSecure Whether the connection to the current website is secure.
 * @property showCertificateDetailsLink Whether the header shows a "Secure connection" link to the certificate details,
 *   instead of the connection security row.
 */
data class SiteSecurityInfo(
    val tabUrl: String,
    val blockedTrackersCount: Int,
    val isTrackingProtectionOn: Boolean,
    val isConnectionSecure: Boolean,
    val showCertificateDetailsLink: Boolean = false,
)

/** Callbacks invoked by [TrackingProtectionPanel]. */
interface TrackingProtectionPanelInteractor {
    /**
     * Called when the user toggles tracking protection for the current site.
     *
     * @param enabled True if tracking protection should be enabled, false otherwise.
     */
    fun toggleTrackingProtection(enabled: Boolean)

    /**
     * Called when the user enables or disables a specific tracker category.
     *
     * @param tracker The tracker identifier, or null to apply to all trackers.
     * @param enabled True if the tracker category should be blocked, false otherwise.
     */
    fun updateTrackingProtectionPolicy(tracker: String?, enabled: Boolean)

    /** Called when the user taps the connection security info row or the "Secure connection" link. */
    fun showConnectionInfo()
}

/**
 * A bottom sheet panel that displays tracking protection details and settings for the current site.
 *
 * @param context The [Context] used to create the panel.
 * @param siteInfo The state of the current website.
 * @param interactor The callbacks invoked by the panel.
 */
class TrackingProtectionPanel(
    context: Context,
    siteInfo: SiteSecurityInfo,
    private val interactor: TrackingProtectionPanelInteractor,
) : BottomSheetDialog(context) {

    private var uiState by mutableStateOf(createUiState(siteInfo))

    init {
        val icons = context.components.icons
        setContentView(
            ComposeView(context).apply {
                setContent {
                    FocusTheme {
                        TrackingProtectionPanelContent(
                            state = uiState,
                            onConnectionClick = interactor::showConnectionInfo,
                            onTrackingProtectionToggle = ::toggleTrackingProtection,
                            onTrackerToggle = ::toggleTracker,
                            favicon = {
                                icons.Loader(url = siteInfo.tabUrl, isPrivate = true) {
                                    WithIcon { icon ->
                                        Image(
                                            painter = icon.painter,
                                            contentDescription = null,
                                            modifier = Modifier.fillMaxSize(),
                                        )
                                    }
                                }
                            },
                        )
                    }
                }
            }
        )
        expand()
    }

    private fun expand() {
        val bottomSheet = findViewById<View>(materialR.id.design_bottom_sheet) as FrameLayout
        BottomSheetBehavior.from(bottomSheet).state = BottomSheetBehavior.STATE_EXPANDED
    }

    /**
     * Updates the space under the drag handle once the QWAC status of the current website is known.
     *
     * @param isQwac Whether the current website presents a QWAC.
     */
    fun updateQwacStatus(isQwac: Boolean) {
        uiState = uiState.copy(isQwac = isQwac)
    }

    private fun createUiState(siteInfo: SiteSecurityInfo): TrackingProtectionPanelUiState {
        val settings = context.settings
        return TrackingProtectionPanelUiState(
            host = siteInfo.tabUrl.tryGetHostFromUrl(),
            showCertificateDetailsLink = siteInfo.showCertificateDetailsLink,
            isConnectionSecure = siteInfo.isConnectionSecure,
            isTrackingProtectionOn = siteInfo.isTrackingProtectionOn,
            blockedTrackers = TrackerCategory.entries.filterTo(mutableSetOf()) { settings.shouldBlock(it) },
            trackersCount = NumberFormat.getIntegerInstance(Locale.getDefault()).format(siteInfo.blockedTrackersCount),
            trackersCountNote = context.getString(R.string.trackers_count_note, context.installedDate),
        )
    }

    private fun toggleTrackingProtection(enabled: Boolean) {
        interactor.toggleTrackingProtection(enabled)
        dismiss()
    }

    private fun toggleTracker(category: TrackerCategory, enabled: Boolean) {
        // The engine policy is rebuilt from the preferences, so they must be written before the interactor is called.
        context.settings.setBlock(category, enabled)
        val blockedTrackers = if (enabled) uiState.blockedTrackers + category else uiState.blockedTrackers - category
        uiState = uiState.copy(blockedTrackers = blockedTrackers)
        interactor.updateTrackingProtectionPolicy(category.trackerChanged().tracker, enabled)
    }
}

private fun Settings.shouldBlock(category: TrackerCategory): Boolean =
    when (category) {
        TrackerCategory.ADVERTISING -> shouldBlockAdTrackers()
        TrackerCategory.ANALYTICS -> shouldBlockAnalyticTrackers()
        TrackerCategory.SOCIAL -> shouldBlockSocialTrackers()
        TrackerCategory.CONTENT -> shouldBlockOtherTrackers()
    }

private fun Settings.setBlock(category: TrackerCategory, enabled: Boolean) =
    when (category) {
        TrackerCategory.ADVERTISING -> setBlockAdTrackers(enabled)
        TrackerCategory.ANALYTICS -> setBlockAnalyticTrackers(enabled)
        TrackerCategory.SOCIAL -> setBlockSocialTrackers(enabled)
        TrackerCategory.CONTENT -> setBlockOtherTrackers(enabled)
    }

private fun TrackerCategory.trackerChanged(): TrackerChanged =
    when (this) {
        TrackerCategory.ADVERTISING -> TrackerChanged.ADVERTISING
        TrackerCategory.ANALYTICS -> TrackerChanged.ANALYTICS
        TrackerCategory.SOCIAL -> TrackerChanged.SOCIAL
        TrackerCategory.CONTENT -> TrackerChanged.CONTENT
    }
