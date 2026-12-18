/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

@file:OptIn(ExperimentalAndroidComponentsApi::class)

package org.mozilla.fenix.ipprotection.store

import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import mozilla.components.ExperimentalAndroidComponentsApi
import mozilla.components.concept.engine.ipprotection.IPProtectionHandler
import mozilla.components.feature.ipprotection.store.ActivationOperation
import mozilla.components.feature.ipprotection.store.CachedLocationStatus
import mozilla.components.feature.ipprotection.store.IPProtectionAction
import mozilla.components.feature.ipprotection.store.IPProtectionStore
import mozilla.components.feature.ipprotection.store.state.EligibilityStatus
import mozilla.components.support.test.middleware.CaptureActionsMiddleware
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.mozilla.fenix.R
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.appstate.AppState
import org.mozilla.geckoview.ExperimentalGeckoViewApi
import org.mozilla.geckoview.IPProtectionController.IPProxyException

@androidx.annotation.OptIn(ExperimentalGeckoViewApi::class)
class IPProtectionSnackbarMiddlewareTest {
    private val connectionError = "Couldn't connect to VPN."
    private val locationUnavailable = "Location unavailable."
    private lateinit var captureMiddleware: CaptureActionsMiddleware<AppState, AppAction>
    private lateinit var appStore: AppStore
    private lateinit var ipProtectionStore: IPProtectionStore
    private lateinit var repository: FakeIPProtectionRepository

    @Before
    fun setup() {
        captureMiddleware = CaptureActionsMiddleware()
        appStore = AppStore(middlewares = listOf(captureMiddleware))
        ipProtectionStore =
            IPProtectionStore(
                middleware =
                    listOf(
                        IPProtectionSnackbarMiddleware(
                            lazyAppStore = lazy { appStore },
                            messages =
                                IPProtectionSnackbarMessages(
                                    connectionError = connectionError,
                                    locationUnavailable = locationUnavailable,
                                ),
                        )
                    )
            )
        repository = FakeIPProtectionRepository()
    }

    @Test
    fun `WHEN ActivationFailed is dispatched THEN ShowSnackbar action is dispatched`() {
        ipProtectionStore.dispatch(IPProtectionAction.ActivationAction.ToggleFailed(ActivationOperation.Activate))

        captureMiddleware.assertLastAction(AppAction.IPProtectionSnackbarAction.ShowSnackbar::class) { action ->
            assertEquals(connectionError, action.title)
        }
    }

    @Test
    fun `GIVEN activation failed with an error other than the data limit WHEN ToggleFailed is dispatched THEN ShowSnackbar action is dispatched`() {
        ipProtectionStore.dispatch(
            IPProtectionAction.ActivationAction.ToggleFailed(
                ActivationOperation.Activate,
                IPProtectionHandler.RequestError(
                    errorCode = IPProxyException.ERROR_NETWORK,
                    cause = IPProxyException.fromErrorString("network-error"),
                ),
            )
        )

        captureMiddleware.assertLastAction(AppAction.IPProtectionSnackbarAction.ShowSnackbar::class) { action ->
            assertEquals(connectionError, action.title)
        }
    }

    @Test
    fun `GIVEN activation failed because the data limit is reached WHEN ToggleFailed is dispatched THEN no snackbar action is dispatched`() {
        ipProtectionStore.dispatch(
            IPProtectionAction.ActivationAction.ToggleFailed(
                ActivationOperation.Activate,
                IPProtectionHandler.RequestError(
                    errorCode = IPProxyException.ERROR_QUOTA_EXHAUSTED,
                    cause = IPProxyException.fromErrorString("quota-exhausted"),
                ),
            )
        )

        captureMiddleware.assertNotDispatched(AppAction.IPProtectionSnackbarAction.ShowSnackbar::class)
    }

    @Test
    fun `WHEN LocationReset is dispatched THEN ShowActionSettingsSnackbar action is dispatched`() {
        ipProtectionStore.dispatch(
            IPProtectionAction.LocationAction.LocationReset(countryCode = "JP", status = CachedLocationStatus.Missing)
        )

        captureMiddleware.assertLastAction(AppAction.IPProtectionSnackbarAction.ShowActionSettingsSnackbar::class) {
            action ->
            assertEquals(R.string.ip_protection_location_selection_reset_snackbar, action.titleResId)
            assertEquals(emptyList<Any>(), action.arguments)
        }
    }

    @Test
    fun `GIVEN no server was found for the location WHEN switching location fails THEN ShowSnackbar action is dispatched`() {
        ipProtectionStore.dispatch(
            IPProtectionAction.LocationAction.LocationSwitchFailed(
                IPProtectionHandler.RequestError(
                    errorCode = IPProxyException.ERROR_SERVER_NOT_FOUND,
                    cause = IPProxyException.fromErrorString("server-not-found"),
                )
            )
        )

        captureMiddleware.assertLastAction(AppAction.IPProtectionSnackbarAction.ShowSnackbar::class) { action ->
            assertEquals(locationUnavailable, action.title)
        }
    }

    @Test
    fun `GIVEN an error that is not no server found WHEN switching location fails THEN no snackbar action is dispatched`() {
        val errors =
            listOf(
                null,
                IPProtectionHandler.RequestError(
                    errorCode = IPProxyException.ERROR_NETWORK,
                    cause = IPProxyException.fromErrorString("network-error"),
                ),
                IPProtectionHandler.RequestError(errorCode = null, cause = RuntimeException("unrelated")),
            )

        errors.forEach { error ->
            ipProtectionStore.dispatch(IPProtectionAction.LocationAction.LocationSwitchFailed(error))
        }

        captureMiddleware.assertNotDispatched(AppAction.IPProtectionSnackbarAction.ShowSnackbar::class)
    }

    @Test
    fun `WHEN an unrelated action is dispatched THEN no snackbar action is dispatched`() {
        ipProtectionStore.dispatch(IPProtectionAction.EligibilityAction.EligibilityChanged(EligibilityStatus.Eligible))

        captureMiddleware.assertNotDispatched(AppAction.IPProtectionSnackbarAction.ShowSnackbar::class)
    }

    @Test
    fun `GIVEN ActivationFailed was dispatched WHEN a new IPProtectionInfoPrompter attaches THEN no second snackbar action is dispatched`() =
        runTest(StandardTestDispatcher()) {
            // Simulates HomeActivity recreation: the same process-scoped IPProtectionStore now has
            // a new observer (a freshly-instantiated IPProtectionInfoPrompter). With the snackbar
            // owned by middleware, the new observer does not re-fire on already-set state.
            ipProtectionStore.dispatch(IPProtectionAction.ActivationAction.ToggleFailed(ActivationOperation.Activate))
            captureMiddleware.assertLastAction(AppAction.IPProtectionSnackbarAction.ShowSnackbar::class)
            captureMiddleware.reset()

            val newPrompter =
                IPProtectionInfoPrompter(
                    store = ipProtectionStore,
                    appStore = appStore,
                    repository = repository,
                    mainDispatcher = StandardTestDispatcher(testScheduler),
                )
            newPrompter.start()
            testScheduler.advanceUntilIdle()

            captureMiddleware.assertNotDispatched(AppAction.IPProtectionSnackbarAction.ShowSnackbar::class)
        }
}
