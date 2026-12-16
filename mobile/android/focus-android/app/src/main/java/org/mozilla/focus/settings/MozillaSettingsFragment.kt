/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import androidx.compose.runtime.Composable
import mozilla.components.browser.state.state.SessionState
import org.mozilla.focus.R
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.state.AppAction
import org.mozilla.focus.state.Screen
import org.mozilla.focus.utils.SupportUtils

/** Settings fragment for Mozilla-related links and information. */
class MozillaSettingsFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.preference_category_mozilla

    @Composable
    override fun Content() {
        MozillaSettingsScreen(
            onAboutClick = { openSettingsPage(Screen.Settings.Page.About) },
            onHelpClick = { openInNewTab(SupportUtils.HELP_URL) },
            onPrivacyNoticeClick = { openInNewTab(SupportUtils.PRIVACY_NOTICE_URL) },
            onTermsOfUseClick = { openInNewTab(SupportUtils.TERMS_OF_USE_URL) },
            onLicensingInfoClick = { openInNewTab("about:license") },
            onLibrariesWeUseClick = { openSettingsPage(Screen.Settings.Page.Licenses) },
            onCrashReportsClick = { openSettingsPage(Screen.Settings.Page.CrashList) },
        )
    }

    private fun openSettingsPage(page: Screen.Settings.Page) {
        requireComponents.appStore.dispatch(AppAction.OpenSettings(page))
    }

    private fun openInNewTab(url: String) {
        val tabId =
            requireComponents.tabsUseCases.addTab(
                url,
                source = SessionState.Source.Internal.Menu,
                selectTab = true,
                private = true,
            )
        requireComponents.appStore.dispatch(AppAction.OpenTab(tabId))
    }
}
