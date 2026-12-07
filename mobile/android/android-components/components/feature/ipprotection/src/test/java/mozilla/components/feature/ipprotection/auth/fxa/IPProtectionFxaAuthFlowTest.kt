/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.ipprotection.auth.fxa

import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import mozilla.components.ExperimentalAndroidComponentsApi
import mozilla.components.concept.sync.FxAEntryPoint
import mozilla.components.feature.ipprotection.store.IPProtectionStore
import mozilla.components.feature.ipprotection.store.state.AccountState
import mozilla.components.feature.ipprotection.store.state.AccountStatus
import mozilla.components.feature.ipprotection.store.state.IPProtectionState
import mozilla.components.service.fxa.manager.FxaAccountManager
import mozilla.components.service.fxa.manager.SCOPE_PROFILE
import mozilla.components.service.fxa.manager.SCOPE_SYNC
import mozilla.components.support.test.eq
import mozilla.components.support.test.mock
import mozilla.components.support.test.whenever
import org.junit.Assert.assertEquals
import org.junit.Test
import org.mockito.Mockito.verify

@OptIn(ExperimentalAndroidComponentsApi::class)
class IPProtectionFxaAuthFlowTest {
    private val testEntryPoint =
        object : FxAEntryPoint {
            override val entryName = "test-entry-point"
        }

    @Test
    fun `WHEN an auth request has an entry point THEN it is used to begin authentication`() = runTest {
        val accountManager: FxaAccountManager = mock()
        whenever(
                accountManager.beginAuthentication(
                    eq(null),
                    eq(testEntryPoint),
                    eq(setOf(IPProtectionFxaAuthFlow.SCOPE_IPPROTECTION, SCOPE_PROFILE, SCOPE_SYNC)),
                    eq("vpn"),
                )
            )
            .thenReturn("https://example.com/oauth")
        val store =
            IPProtectionStore(
                initialState =
                    IPProtectionState(
                        accountState =
                            AccountState(
                                status = AccountStatus.RequestingAuthentication,
                                authEntrypoint = testEntryPoint,
                            )
                    )
            )
        var requestedUrl: String? = null
        val flow =
            IPProtectionFxaAuthFlow(
                accountManager = accountManager,
                store = store,
                entrypoint =
                    object : FxAEntryPoint {
                        override val entryName = "fragment-entry-point"
                    },
                onAuthRequested = { url, _ -> requestedUrl = url },
                dispatcher = StandardTestDispatcher(testScheduler),
            )

        flow.start()
        testScheduler.advanceUntilIdle()

        verify(accountManager)
            .beginAuthentication(
                eq(null),
                eq(testEntryPoint),
                eq(setOf(IPProtectionFxaAuthFlow.SCOPE_IPPROTECTION, SCOPE_PROFILE, SCOPE_SYNC)),
                eq("vpn"),
            )
        assertEquals("https://example.com/oauth", requestedUrl)
        flow.stop()
    }
}
