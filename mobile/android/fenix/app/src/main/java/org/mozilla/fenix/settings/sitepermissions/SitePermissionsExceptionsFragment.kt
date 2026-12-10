/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.sitepermissions

import android.content.DialogInterface
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.Fragment
import androidx.fragment.compose.content
import androidx.lifecycle.lifecycleScope
import androidx.paging.Pager
import androidx.paging.PagingConfig
import androidx.paging.PagingData
import androidx.paging.cachedIn
import androidx.paging.compose.collectAsLazyPagingItems
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Dispatchers.Main
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.launch
import mozilla.components.concept.engine.permission.SitePermissions
import mozilla.components.ui.widgets.withCenterAlignedButtons
import org.mozilla.fenix.NavHostActivity
import org.mozilla.fenix.R
import org.mozilla.fenix.e2e.SystemInsetsPaddedFragment
import org.mozilla.fenix.ext.nav
import org.mozilla.fenix.ext.requireComponents
import org.mozilla.fenix.settings.sitepermissions.ui.SitePermissionsExceptionsScreen
import org.mozilla.fenix.theme.FirefoxTheme

private const val MAX_ITEMS_PER_PAGE = 50

/** Settings screen allowing users to configure browser permissions exceptions for specific websites. */
class SitePermissionsExceptionsFragment : Fragment(), SystemInsetsPaddedFragment {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        (activity as NavHostActivity).getSupportActionBarAndInflateIfNecessary().show()
    }

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View {
        val sitePermissions = pagedSitePermissions().cachedIn(viewLifecycleOwner.lifecycleScope)

        return content {
            FirefoxTheme {
                SitePermissionsExceptionsScreen(
                    exceptions = sitePermissions.collectAsLazyPagingItems(),
                    onExceptionClick = ::openSitePermissionsDetails,
                    onClearAllClick = ::showClearAllSitePermissionsDialog,
                )
            }
        }
    }

    private fun pagedSitePermissions(): Flow<PagingData<SitePermissions>> {
        val permissionStorage = requireComponents.core.permissionStorage
        return flow {
                val dataSourceFactory = permissionStorage.getSitePermissionsPaged()
                val config = PagingConfig(pageSize = MAX_ITEMS_PER_PAGE, enablePlaceholders = false)
                emitAll(Pager(config, null, dataSourceFactory.asPagingSourceFactory()).flow)
            }
            .flowOn(Dispatchers.IO)
    }

    private fun showClearAllSitePermissionsDialog() {
        MaterialAlertDialogBuilder(requireContext())
            .apply {
                setMessage(R.string.confirm_clear_permissions_on_all_sites)
                setTitle(R.string.clear_permissions)
                setPositiveButton(R.string.clear_permissions_positive) { dialog: DialogInterface, _ ->
                    deleteAllSitePermissions()
                    dialog.dismiss()
                }
                setNegativeButton(R.string.clear_permissions_negative) { dialog: DialogInterface, _ ->
                    dialog.cancel()
                }
            }
            .show()
            .withCenterAlignedButtons()
    }

    private fun deleteAllSitePermissions() {
        viewLifecycleOwner.lifecycleScope.launch(Main) {
            requireComponents.core.permissionStorage.deleteAllSitePermissions()
            // Reload the selected session.
            requireComponents.useCases.sessionUseCases.reload()
        }
    }

    private fun openSitePermissionsDetails(sitePermissions: SitePermissions) {
        val directions =
            SitePermissionsExceptionsFragmentDirections.actionSitePermissionsToExceptionsToSitePermissionsDetails(
                sitePermissions
            )
        nav(R.id.sitePermissionsExceptionsFragment, directions)
    }
}
