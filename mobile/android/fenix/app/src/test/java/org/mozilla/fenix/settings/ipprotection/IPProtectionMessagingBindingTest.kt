/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

@file:OptIn(ExperimentalAndroidComponentsApi::class, ExperimentalCoroutinesApi::class)

package org.mozilla.fenix.settings.ipprotection

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import mozilla.components.ExperimentalAndroidComponentsApi
import mozilla.components.concept.engine.ipprotection.CurrentAuthProvider
import mozilla.components.concept.engine.ipprotection.ProxyState
import mozilla.components.concept.engine.ipprotection.ServiceState
import mozilla.components.feature.ipprotection.store.IPProtectionAction
import mozilla.components.feature.ipprotection.store.IPProtectionAction.ServiceAction
import mozilla.components.feature.ipprotection.store.IPProtectionStore
import mozilla.components.feature.ipprotection.store.state.AccountState
import mozilla.components.feature.ipprotection.store.state.AccountStatus
import mozilla.components.feature.ipprotection.store.state.Authorized
import mozilla.components.feature.ipprotection.store.state.EligibilityStatus
import mozilla.components.feature.ipprotection.store.state.IPProtectionState
import mozilla.components.feature.ipprotection.store.state.ProxyStatus
import mozilla.components.service.nimbus.messaging.Message
import mozilla.components.service.nimbus.messaging.MessageAction
import mozilla.components.service.nimbus.messaging.MessageData
import mozilla.components.service.nimbus.messaging.MessageSurfaceId
import mozilla.components.service.nimbus.messaging.SettingsVpnCardContent
import mozilla.components.service.nimbus.messaging.StyleData
import mozilla.components.service.nimbus.messaging.TypedMessage
import mozilla.components.support.test.middleware.CaptureActionsMiddleware
import mozilla.components.support.test.robolectric.testContext
import org.junit.Before
import org.junit.runner.RunWith
import org.mozilla.experiments.nimbus.NullVariables
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.Evaluate
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction.UpdateMessageToShow
import org.mozilla.fenix.components.appstate.AppState
import org.mozilla.fenix.messaging.FenixMessageSurfaceId
import org.mozilla.fenix.messaging.FenixMessageSurfaces

@RunWith(AndroidJUnit4::class)
class IPProtectionMessagingBindingTest {

    private val testDispatcher = StandardTestDispatcher()
    private val captureActions = CaptureActionsMiddleware<AppState, AppAction>()
    private val vpnMessage = createMessage(FenixMessageSurfaceId.SETTINGS_VPN)
    private val noAction = MessageAction()

    @Before
    fun setup() {
        NullVariables.instance.setContext(testContext)
    }

    @Test
    fun `GIVEN binding is started, WHEN user is using GPI, service is Ready and there is no account, THEN the surface is evaluated`() =
        runTest(testDispatcher) {
            val appStore = AppStore(middlewares = listOf(captureActions))
            val ipProtectionStore =
                buildIpProtectionStore(
                    serviceStatus = ServiceState.Ready,
                    authProvider = CurrentAuthProvider.Gpi,
                    accountStatus = AccountStatus.NoAccount,
                )
            val controller = createBinding(appStore, ipProtectionStore)

            controller.start()
            runCurrent()

            captureActions.assertFirstAction(Evaluate::class) { action ->
                assertEquals(FenixMessageSurfaceId.SETTINGS_VPN, action.surface)
            }
        }

    @Test
    fun `GIVEN binding is started, WHEN account is not yet resolved, THEN the surface is not evaluated`() =
        runTest(testDispatcher) {
            val appStore = AppStore(middlewares = listOf(captureActions))
            val ipProtectionStore =
                buildIpProtectionStore(
                    serviceStatus = ServiceState.Ready,
                    authProvider = CurrentAuthProvider.Gpi,
                    accountStatus = AccountStatus.Uninitialized,
                )
            val controller = createBinding(appStore, ipProtectionStore)

            controller.start()
            runCurrent()

            captureActions.assertNotDispatched(Evaluate::class)
        }

    @Test
    fun `GIVEN binding is started, WHEN the auth provider changes, THEN the surface is re-evaluated with the new trigger context`() =
        runTest(testDispatcher) {
            val appStore = AppStore(middlewares = listOf(captureActions))
            val ipProtectionStore =
                buildIpProtectionStore(
                    serviceStatus = ServiceState.Ready,
                    authProvider = CurrentAuthProvider.Fxa,
                    accountStatus = AccountStatus.Authenticated,
                    eligibilityStatus = EligibilityStatus.UnsupportedRegion,
                )
            val controller = createBinding(appStore, ipProtectionStore)

            controller.start()
            runCurrent()

            ipProtectionStore.dispatch(ServiceAction.CurrentAuthProviderChanged(authProvider = CurrentAuthProvider.Gpi))
            runCurrent()

            captureActions.assertLastAction(Evaluate::class) { action ->
                assertEquals(FenixMessageSurfaceId.SETTINGS_VPN, action.surface)
                assertEquals(
                    createTriggerContext(
                        authProvider = "gpi",
                        isReadyToUse = false,
                        isEnabled = false,
                        usageResetPromptPending = false,
                    ),
                    action.triggerContext,
                )
            }
        }

    @Test
    fun `GIVEN binding is started, WHEN the usage quota prompt state changes, THEN the surface is re-evaluated with the new trigger context`() =
        runTest(testDispatcher) {
            val appStore = AppStore(middlewares = listOf(captureActions))
            val ipProtectionStore =
                buildIpProtectionStore(
                    serviceStatus = ServiceState.Ready,
                    authProvider = CurrentAuthProvider.Fxa,
                    accountStatus = AccountStatus.Authenticated,
                    usageQuotaResetPromptPending = false,
                )

            val controller = createBinding(appStore, ipProtectionStore)

            controller.start()
            runCurrent()

            ipProtectionStore.dispatch(IPProtectionAction.UsageAction.UsageResetPromptPending(pending = true))
            runCurrent()

            captureActions.assertLastAction(Evaluate::class) { action ->
                assertEquals(FenixMessageSurfaceId.SETTINGS_VPN, action.surface)
                assertEquals(
                    createTriggerContext(
                        authProvider = "fxa",
                        isReadyToUse = true,
                        isEnabled = false,
                        usageResetPromptPending = true,
                    ),
                    action.triggerContext,
                )
            }
        }

    @Test
    fun `GIVEN binding is started, WHEN the proxy state changes, THEN the surface is re-evaluated with the new trigger context`() =
        runTest(testDispatcher) {
            val appStore = AppStore(middlewares = listOf(captureActions))
            val ipProtectionStore =
                buildIpProtectionStore(
                    serviceStatus = ServiceState.Ready,
                    authProvider = CurrentAuthProvider.Fxa,
                    accountStatus = AccountStatus.Authenticated,
                    proxyStatus = Authorized.Idle,
                    usageQuotaResetPromptPending = false,
                )

            val controller = createBinding(appStore, ipProtectionStore)

            controller.start()
            runCurrent()

            ipProtectionStore.dispatch(
                IPProtectionAction.ProxyAction.ProxyStateChanged(proxyState = ProxyState.ACTIVATING)
            )
            runCurrent()

            captureActions.assertLastAction(Evaluate::class) { action ->
                assertEquals(FenixMessageSurfaceId.SETTINGS_VPN, action.surface)
                assertEquals(
                    createTriggerContext(
                        authProvider = "fxa",
                        isReadyToUse = true,
                        isEnabled = false,
                        usageResetPromptPending = false,
                    ),
                    action.triggerContext,
                )
            }

            ipProtectionStore.dispatch(IPProtectionAction.ProxyAction.ProxyStateChanged(proxyState = ProxyState.ACTIVE))
            runCurrent()

            captureActions.assertLastAction(Evaluate::class) { action ->
                assertEquals(FenixMessageSurfaceId.SETTINGS_VPN, action.surface)
                assertEquals(
                    createTriggerContext(
                        authProvider = "fxa",
                        isReadyToUse = true,
                        isEnabled = true,
                        usageResetPromptPending = false,
                    ),
                    action.triggerContext,
                )
            }
        }

    @Test
    fun `GIVEN binding is started, WHEN none of the trigger context values change, THEN the surface is not re-evaluated`() =
        runTest(testDispatcher) {
            val appStore = AppStore(middlewares = listOf(captureActions))
            val ipProtectionStore =
                buildIpProtectionStore(
                    serviceStatus = ServiceState.Ready,
                    authProvider = CurrentAuthProvider.Fxa,
                    accountStatus = AccountStatus.Authenticated,
                    usageQuotaResetPromptPending = true,
                )
            val controller = createBinding(appStore, ipProtectionStore)

            controller.start()
            runCurrent()

            // assert initial state
            captureActions.assertLastAction(Evaluate::class) { action ->
                assertEquals(
                    createTriggerContext(
                        authProvider = "fxa",
                        isReadyToUse = true,
                        isEnabled = false,
                        usageResetPromptPending = true,
                    ),
                    action.triggerContext,
                    "Initial state is not as expected",
                )
            }
            captureActions.reset()

            // Ready service status should not cause re-evaluation
            ipProtectionStore.dispatch(ServiceAction.ServiceStateChanged(ServiceState.Ready))
            runCurrent()
            captureActions.assertNoActionDispatched()

            // Same auth provider should not trigger re-evaluation
            ipProtectionStore.dispatch(ServiceAction.CurrentAuthProviderChanged(CurrentAuthProvider.Fxa))
            runCurrent()
            captureActions.assertNoActionDispatched()

            // Same quota reset prompt state should not trigger re-evaluation
            ipProtectionStore.dispatch(IPProtectionAction.UsageAction.UsageResetPromptPending(pending = true))
            runCurrent()
            captureActions.assertNoActionDispatched()
        }

    @Test
    fun `GIVEN binding is started, WHEN the auth provider is unknown, THEN the surface is not evaluated`() =
        runTest(testDispatcher) {
            val appStore = AppStore(middlewares = listOf(captureActions))
            val ipProtectionStore =
                buildIpProtectionStore(
                    serviceStatus = ServiceState.Ready,
                    authProvider = CurrentAuthProvider.Unknown,
                    accountStatus = AccountStatus.NoAccount,
                )
            val controller = createBinding(appStore, ipProtectionStore)

            controller.start()
            runCurrent()

            captureActions.assertNotDispatched(Evaluate::class)
        }

    @Test
    fun `GIVEN binding is started, WHEN service is not ready, THEN the surface is not evaluated`() =
        runTest(testDispatcher) {
            val appStore = AppStore(middlewares = listOf(captureActions))
            val ipProtectionStore =
                buildIpProtectionStore(
                    serviceStatus = ServiceState.Uninitialized,
                    authProvider = CurrentAuthProvider.Gpi,
                    accountStatus = AccountStatus.NoAccount,
                )
            val controller = createBinding(appStore, ipProtectionStore)

            controller.start()
            runCurrent()

            captureActions.assertNotDispatched(Evaluate::class)
        }

    @Test
    fun `GIVEN binding is started, WHEN a new message for the VPN surface is available, THEN the message is emitted`() =
        runTest(testDispatcher) {
            val appStore = AppStore()
            val controller = createBinding(appStore)
            controller.start()
            testScheduler.advanceUntilIdle()

            appStore.dispatch(UpdateMessageToShow(vpnMessage))
            testScheduler.advanceUntilIdle()

            assertEquals(decodeVpnMessage().withoutAction(), controller.message.value.withoutAction())
        }

    @Test
    fun `GIVEN binding is started, WHEN a new message for other screens are available, THEN they are ignored`() =
        runTest(testDispatcher) {
            val appStore = AppStore()
            val controller = createBinding(appStore)
            val homescreenMessage = createMessage(FenixMessageSurfaceId.HOMESCREEN)
            val notificationMessage = createMessage(FenixMessageSurfaceId.NOTIFICATION)
            controller.start()
            runCurrent()

            appStore.dispatch(UpdateMessageToShow(homescreenMessage))
            runCurrent()
            assertNull(controller.message.value)

            appStore.dispatch(UpdateMessageToShow(notificationMessage))
            runCurrent()
            assertNull(controller.message.value)
        }

    @Test
    fun `GIVEN binding is stopped, WHEN the app store emits new messages for the VPN surface, THEN they are ignored`() =
        runTest(testDispatcher) {
            val appStore = AppStore()
            val controller = createBinding(appStore)
            val replacementMessage = createMessage(FenixMessageSurfaceId.SETTINGS_VPN, id = "replacement")
            controller.start()
            runCurrent()
            appStore.dispatch(UpdateMessageToShow(vpnMessage))
            runCurrent()
            assertEquals(decodeVpnMessage().withoutAction(), controller.message.value.withoutAction())

            controller.stop()
            appStore.dispatch(UpdateMessageToShow(replacementMessage))
            runCurrent()

            assertEquals(decodeVpnMessage().withoutAction(), controller.message.value.withoutAction())
        }

    @Test
    fun `GIVEN binding is stopped, WHEN the ip protection store receives valid state, THEN they are ignored`() =
        runTest(testDispatcher) {
            val appStore = AppStore(middlewares = listOf(captureActions))
            val ipProtectionStore =
                buildIpProtectionStore(
                    serviceStatus = ServiceState.Uninitialized,
                    authProvider = CurrentAuthProvider.Gpi,
                    accountStatus = AccountStatus.NoAccount,
                )
            val controller = createBinding(appStore, ipProtectionStore)
            controller.start()
            runCurrent()

            controller.stop()
            ipProtectionStore.dispatch(ServiceAction.ServiceStateChanged(ServiceState.Ready))
            runCurrent()

            captureActions.assertNotDispatched(Evaluate::class)
        }

    private fun buildIpProtectionStore(
        serviceStatus: ServiceState,
        authProvider: CurrentAuthProvider,
        accountStatus: AccountStatus,
        proxyStatus: ProxyStatus = Authorized.Idle,
        eligibilityStatus: EligibilityStatus = EligibilityStatus.Eligible,
        usageQuotaResetPromptPending: Boolean = false,
    ): IPProtectionStore =
        IPProtectionStore(
            initialState =
                IPProtectionState(
                    serviceStatus = serviceStatus,
                    currentAuthProvider = authProvider,
                    accountState = AccountState(status = accountStatus),
                    eligibilityStatus = eligibilityStatus,
                    proxyStatus = proxyStatus,
                    usageQuotaResetPromptPending = usageQuotaResetPromptPending,
                )
        )

    private fun createBinding(
        appStore: AppStore,
        ipProtectionStore: IPProtectionStore = IPProtectionStore(),
    ): IPProtectionMessagingBinding =
        IPProtectionMessagingBinding(
            appStore = appStore,
            iPProtectionStore = ipProtectionStore,
            mainDispatcher = testDispatcher,
        )

    private fun decodeVpnMessage() = requireNotNull(FenixMessageSurfaces.SETTINGS_VPN.decoder.decode(vpnMessage))

    // `MessageAction` has no `equals`, so the tests compare the messages without their actions.
    private fun TypedMessage<*, SettingsVpnCardContent>?.withoutAction() =
        this?.let { TypedMessage(it.id, it.surfaceOptions, it.content.copy(messageAction = noAction)) }

    private fun createMessage(surface: MessageSurfaceId, id: String = surface): Message =
        Message(
            id = id,
            data = MessageData(surface = surface),
            envelope = Message.Envelope(style = StyleData(maxDisplayCount = 1)),
            metadata = Message.Metadata(id = id),
        )

    private fun createTriggerContext(
        authProvider: String = "fxa",
        isReadyToUse: Boolean = true,
        isEnabled: Boolean = false,
        usageResetPromptPending: Boolean = false,
    ): Map<String, Any> {
        return mapOf(
            "vpn" to
                mapOf<String, Any>(
                    "auth_provider" to authProvider,
                    "is_ready_to_use" to isReadyToUse,
                    "is_enabled" to isEnabled,
                    "usage_reset_prompt_pending" to usageResetPromptPending,
                )
        )
    }
}
