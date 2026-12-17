/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components

import android.content.Intent
import io.mockk.mockk
import kotlinx.coroutines.test.TestScope
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.feature.pwa.ManifestStorage
import mozilla.components.feature.search.SearchUseCases
import mozilla.components.feature.session.SessionUseCases
import mozilla.components.feature.tabs.CustomTabsUseCases
import mozilla.components.feature.tabs.TabsUseCases
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.ShortcutsMenu
import org.mozilla.fenix.helpers.FenixGleanTestRule
import org.mozilla.fenix.shortcut.StaticShortcutIntentProcessor
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class IntentProcessorsTest {

    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    private val store = BrowserStore()
    private val sessionUseCases = SessionUseCases(store)
    private val tabsUseCases = TabsUseCases(store)

    private val intentProcessors =
        IntentProcessors(
            context = testContext,
            store = store,
            sessionUseCases = sessionUseCases,
            tabsUseCases = tabsUseCases,
            customTabsUseCases = CustomTabsUseCases(store, sessionUseCases.loadUrl),
            searchUseCases = SearchUseCases(store, tabsUseCases, sessionUseCases),
            manifestStorage = ManifestStorage(testContext),
            engine = mockk(),
            applicationScope = TestScope(),
        )

    private fun processStaticShortcut(action: String): Boolean {
        val intent = Intent(action)
        return intentProcessors.staticShortcutIntentProcessors.any { it.process(intent) }
    }

    @Test
    fun `WHEN the passwords shortcut intent is processed THEN passwordsTapped is recorded`() {
        assertNull(ShortcutsMenu.passwordsTapped.testGetValue())

        assertTrue(processStaticShortcut(StaticShortcutIntentProcessor.ACTION_OPEN_PASSWORD_MANAGER))

        assertEquals(1, ShortcutsMenu.passwordsTapped.testGetValue()?.size)
    }

    @Test
    fun `WHEN the app icon shortcut intent is processed THEN appIconTapped is recorded`() {
        assertNull(ShortcutsMenu.appIconTapped.testGetValue())

        assertTrue(processStaticShortcut(StaticShortcutIntentProcessor.ACTION_OPEN_APP_ICON_SETTINGS))

        assertEquals(1, ShortcutsMenu.appIconTapped.testGetValue()?.size)
        assertNull(ShortcutsMenu.passwordsTapped.testGetValue())
    }
}
