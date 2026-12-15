/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.permissions

import android.os.Bundle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.mozilla.focus.R
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.settings.BaseComposeFragment
import org.mozilla.focus.settings.permissions.permissionoptions.SitePermission
import org.mozilla.focus.settings.permissions.permissionoptions.SitePermissionOptionsStorage
import org.mozilla.focus.state.AppAction

/** Settings fragment for managing site permissions. */
class SitePermissionsFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.preference_site_permissions

    private var uiState by mutableStateOf<SitePermissionsUiState?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        uiState = readUiState()
    }

    override fun onResume() {
        super.onResume()
        uiState = readUiState()
    }

    @Composable
    override fun Content() {
        val state = uiState ?: return
        SitePermissionsScreen(
            state = state,
            onSitePermissionClick = ::navigateToSitePermissionOptionsScreen,
        )
    }

    private fun readUiState(): SitePermissionsUiState =
        SitePermissionOptionsStorage(requireContext()).toSitePermissionsUiState()

    private fun navigateToSitePermissionOptionsScreen(sitePermission: SitePermission) {
        requireComponents.appStore.dispatch(AppAction.OpenSitePermissionOptionsScreen(sitePermission = sitePermission))
    }
}
