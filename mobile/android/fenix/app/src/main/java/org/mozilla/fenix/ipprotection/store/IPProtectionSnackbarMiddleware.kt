/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

@file:OptIn(ExperimentalAndroidComponentsApi::class)

package org.mozilla.fenix.ipprotection.store

import mozilla.components.ExperimentalAndroidComponentsApi
import mozilla.components.feature.ipprotection.store.IPProtectionAction
import mozilla.components.feature.ipprotection.store.state.IPProtectionState
import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store
import org.mozilla.fenix.R
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction.IPProtectionSnackbarAction
import org.mozilla.geckoview.ExperimentalGeckoViewApi
import org.mozilla.geckoview.IPProtectionController.IPProxyException

/**
 * Localized snackbar messages dispatched by [IPProtectionSnackbarMiddleware].
 *
 * @property connectionError Message shown when activation fails for a reason other than the data limit.
 * @property locationUnavailable Message shown when switching location fails because no server was found for it.
 */
data class IPProtectionSnackbarMessages(val connectionError: String, val locationUnavailable: String)

/**
 * A middleware for observing error states in [IPProtectionState] and notifying the Snackbar for user-facing messaging.
 *
 * This differs from the [IPProtectionInfoPrompter] which is similar, but handles sticky snackbar messages.
 */
@androidx.annotation.OptIn(ExperimentalGeckoViewApi::class)
class IPProtectionSnackbarMiddleware(
    private val lazyAppStore: Lazy<AppStore>,
    private val messages: IPProtectionSnackbarMessages,
) : Middleware<IPProtectionState, IPProtectionAction> {
    override fun invoke(
        store: Store<IPProtectionState, IPProtectionAction>,
        next: (IPProtectionAction) -> Unit,
        action: IPProtectionAction,
    ) {
        next(action)
        when (action) {
            is IPProtectionAction.ActivationAction.ToggleFailed ->
                if (action.error?.errorCode != IPProxyException.ERROR_QUOTA_EXHAUSTED) {
                    lazyAppStore.value.dispatch(
                        IPProtectionSnackbarAction.ShowSnackbar(title = messages.connectionError)
                    )
                }

            is IPProtectionAction.LocationAction.LocationReset ->
                lazyAppStore.value.dispatch(
                    IPProtectionSnackbarAction.ShowActionSettingsSnackbar(
                        titleResId = R.string.ip_protection_location_selection_reset_snackbar
                    )
                )

            is IPProtectionAction.LocationAction.LocationSwitchFailed ->
                if (action.error?.errorCode == IPProxyException.ERROR_SERVER_NOT_FOUND) {
                    lazyAppStore.value.dispatch(
                        IPProtectionSnackbarAction.ShowSnackbar(title = messages.locationUnavailable)
                    )
                }

            else -> {
                // no-op
            }
        }
    }
}
