/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.customtabs

import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.IBinder
import android.support.customtabs.ICustomTabsCallback
import android.support.customtabs.ICustomTabsService
import androidx.browser.customtabs.CustomTabsService
import androidx.core.net.toUri
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.assertNotNull
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.test.runTest
import mozilla.components.concept.engine.Engine
import mozilla.components.feature.customtabs.store.CustomTabsServiceStore
import mozilla.components.service.digitalassetlinks.RelationChecker
import mozilla.components.support.test.mock
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.verify

@RunWith(AndroidJUnit4::class)
class AbstractCustomTabsServiceTest {

    @Test
    // No public API replaces calling the ICustomTabsService.Stub that onBind returns.
    @SuppressLint("RestrictedApi")
    fun customTabService() = runTest {
        val customTabsService =
            object : MockCustomTabsService(this) {
                override val customTabsServiceStore = CustomTabsServiceStore()

                override fun getPackageManager(): PackageManager = mock()
            }

        val customTabsServiceStub = customTabsService.onBind(mock())
        testScheduler.advanceUntilIdle()

        assertNotNull(customTabsServiceStub)

        val stub = customTabsServiceStub as ICustomTabsService.Stub

        val callback = mock<ICustomTabsCallback>()
        doReturn(mock<IBinder>()).`when`(callback).asBinder()

        assertTrue(stub.warmup(123))
        assertTrue(stub.newSession(callback))
        assertNull(stub.extraCommand("", mock()))
        assertFalse(stub.updateVisuals(mock(), mock()))
        assertFalse(stub.requestPostMessageChannel(mock(), mock()))
        assertEquals(
            CustomTabsService.RESULT_FAILURE_DISALLOWED,
            stub.postMessage(mock(), "", mock()),
        )
        assertFalse(
            stub.validateRelationship(
                mock(),
                0,
                mock(),
                mock(),
            )
        )
        assertTrue(
            stub.mayLaunchUrl(
                mock(),
                mock(),
                mock(),
                emptyList<Bundle>(),
            )
        )
    }

    @Test
    // No public API replaces calling the ICustomTabsService.Stub that onBind returns.
    @SuppressLint("RestrictedApi")
    fun `Warmup will access engine instance`() = runTest {
        var engineAccessed = false

        val customTabsService =
            object : MockCustomTabsService(this) {
                override val engine: Engine
                    get() {
                        engineAccessed = true
                        return mock()
                    }
            }

        val stub = customTabsService.onBind(mock()) as ICustomTabsService.Stub

        assertTrue(stub.warmup(42))
        testScheduler.runCurrent()

        assertTrue(engineAccessed)
    }

    @Test
    // No public API replaces calling the ICustomTabsService.Stub that onBind returns.
    @SuppressLint("RestrictedApi")
    fun `mayLaunchUrl opens a speculative connection for most likely URL`() = runTest {
        val engine: Engine = mock()

        val customTabsService =
            object : MockCustomTabsService(this) {
                override val engine: Engine = engine
            }

        val stub = customTabsService.onBind(mock()) as ICustomTabsService.Stub
        testScheduler.advanceUntilIdle()

        assertTrue(stub.mayLaunchUrl(mock(), "https://www.mozilla.org".toUri(), Bundle(), listOf()))

        verify(engine).speculativeConnect("https://www.mozilla.org")
    }

    @Test
    fun `verifier is only created when store and client are provided`() = runTest {
        val basic = MockCustomTabsService(this)
        assertNull(basic.verifier)

        val both =
            object : MockCustomTabsService(this) {
                override val relationChecker: RelationChecker = mock()

                override fun getPackageManager(): PackageManager = mock()
            }
        testScheduler.advanceUntilIdle()

        assertNotNull(both.verifier)
    }

    private open class MockCustomTabsService(override val scope: CoroutineScope) : AbstractCustomTabsService() {
        override val engine: Engine = mock()
        override val customTabsServiceStore: CustomTabsServiceStore = mock()
    }
}
