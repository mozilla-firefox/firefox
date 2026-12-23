/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

@file:OptIn(ExperimentalAndroidComponentsApi::class)

package org.mozilla.fenix.settings.ipprotection

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import mozilla.components.ExperimentalAndroidComponentsApi
import mozilla.components.concept.engine.ipprotection.CurrentAuthProvider
import mozilla.components.concept.engine.ipprotection.ServiceState
import mozilla.components.feature.ipprotection.store.IPProtectionStore
import mozilla.components.feature.ipprotection.store.state.AccountStatus
import mozilla.components.feature.ipprotection.store.state.IPProtectionState
import mozilla.components.feature.ipprotection.store.state.IPProtectionStatus
import mozilla.components.feature.ipprotection.store.state.ipProtectionStatus
import mozilla.components.lib.state.helpers.AbstractBinding
import mozilla.components.service.nimbus.messaging.SettingsVpnCardContent
import mozilla.components.service.nimbus.messaging.TypedMessage
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction
import org.mozilla.fenix.messaging.FenixMessageSurfaceId
import org.mozilla.fenix.messaging.FenixMessageSurfaces
import org.mozilla.fenix.messaging.messageFlow

/**
 * Binds the [AppStore] Nimbus messages to [IPProtectionStore] while the VPN settings surface is available.
 *
 * @param appStore The [AppStore] handling the messages
 * @param iPProtectionStore The IP protection store
 * @param mainDispatcher Main dispatcher on which the state is observed
 */
class IPProtectionMessagingBinding(
    private val appStore: AppStore,
    iPProtectionStore: IPProtectionStore,
    mainDispatcher: CoroutineDispatcher = Dispatchers.Main,
) : AbstractBinding<IPProtectionState>(iPProtectionStore, mainDispatcher) {

    /** Messages eligible to be shown on the IP Protection screen */
    val message: StateFlow<TypedMessage<*, SettingsVpnCardContent>?>
        field = MutableStateFlow(null)

    override suspend fun onState(flow: Flow<IPProtectionState>) {
        coroutineScope {
            launch { observeIpProtectionState(flow) }
            launch { observeIpProtectionMessages() }
        }
    }

    private suspend fun observeIpProtectionState(flow: Flow<IPProtectionState>) {
        flow
            .distinctUntilChanged { old, new ->
                old.serviceStatus == new.serviceStatus &&
                    old.currentAuthProvider == new.currentAuthProvider &&
                    old.ipProtectionStatus == new.ipProtectionStatus &&
                    old.usageQuotaResetPromptPending == new.usageQuotaResetPromptPending
            }
            .filter { it.readyForEvaluation() }
            .map { state ->
                state.toMessageContext()
            }
            .distinctUntilChanged()
            .collect { context ->
                appStore.dispatch(MessagingAction.Evaluate(FenixMessageSurfaceId.SETTINGS_VPN, context))
            }
    }

    private suspend fun observeIpProtectionMessages() {
        appStore.messageFlow(FenixMessageSurfaces.SETTINGS_VPN).collect { vpnMessage ->
            message.value = vpnMessage
        }
    }

    /**
     * The state is ready for evaluation when the service status, current auth provider, account status and ip
     * protection status are initialized.
     */
    private fun IPProtectionState.readyForEvaluation(): Boolean {
        val serviceInitialized = serviceStatus != ServiceState.Uninitialized
        val authProviderInitialized = currentAuthProvider != CurrentAuthProvider.Unknown
        val accountInitialized = accountState.status != AccountStatus.Uninitialized
        val ipProtectionInitialized = ipProtectionStatus != IPProtectionStatus.Uninitialized

        return serviceInitialized && authProviderInitialized && accountInitialized && ipProtectionInitialized
    }
}
