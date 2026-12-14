/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings

import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.mockk
import mozilla.components.browser.state.action.BrowserAction
import mozilla.components.browser.state.action.EngineAction
import mozilla.components.browser.state.engine.EngineMiddleware
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.state.createTab
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.concept.engine.DefaultSettings
import mozilla.components.feature.session.SessionUseCases
import mozilla.components.support.test.middleware.CaptureActionsMiddleware
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.settings.AccessibilityFragment.SettingStorageDelegate
import org.mozilla.fenix.utils.Settings

@RunWith(AndroidJUnit4::class)
class AccessibilityFragmentTest {
    private lateinit var settings: Settings
    private lateinit var engineSettings: DefaultSettings
    private lateinit var captureActionsMiddleware: CaptureActionsMiddleware<BrowserState, BrowserAction>
    private lateinit var delegate: SettingStorageDelegate

    @Before
    fun setup() {
        settings = Settings(testContext)
        engineSettings = DefaultSettings(fontInflationEnabled = true)
        captureActionsMiddleware = CaptureActionsMiddleware()
        val tab = createTab(url = "https://www.mozilla.org", id = TAB_ID)
        val browserStore =
            BrowserStore(
                initialState = BrowserState(tabs = listOf(tab), selectedTabId = TAB_ID),
                middleware = listOf(captureActionsMiddleware) + EngineMiddleware.create(engine = mockk(relaxed = true)),
            )
        delegate =
            SettingStorageDelegate(
                settings = settings,
                engineSettings = engineSettings,
                sessionUseCases = SessionUseCases(browserStore),
            )
    }

    @Test
    fun `WHEN automatic font sizing is turned off THEN it is saved, font inflation is disabled and the page reloads`() {
        delegate.onAutoSizeChanged(false)

        assertFalse(settings.shouldUseAutoSize)
        assertEquals(false, engineSettings.fontInflationEnabled)
        captureActionsMiddleware.assertLastAction(EngineAction.ReloadAction::class) { assertEquals(TAB_ID, it.tabId) }
    }

    @Test
    fun `WHEN automatic font sizing is turned on THEN it is saved, font inflation is enabled and the page reloads`() {
        settings.shouldUseAutoSize = false
        engineSettings.fontInflationEnabled = false

        delegate.onAutoSizeChanged(true)

        assertTrue(settings.shouldUseAutoSize)
        assertEquals(true, engineSettings.fontInflationEnabled)
        captureActionsMiddleware.assertLastAction(EngineAction.ReloadAction::class) { assertEquals(TAB_ID, it.tabId) }
    }

    @Test
    fun `WHEN the font size factor changes THEN it is saved and the page reloads`() {
        delegate.onFontSizeFactorChanged(1.8f)

        assertEquals(1.8f, settings.fontSizeFactor)
        captureActionsMiddleware.assertLastAction(EngineAction.ReloadAction::class) { assertEquals(TAB_ID, it.tabId) }
    }

    @Test
    fun `WHEN forced zoom changes THEN it is saved without reloading the page`() {
        delegate.onForceZoomChanged(true)

        assertTrue(settings.forceEnableZoom)
        captureActionsMiddleware.assertNotDispatched(EngineAction.ReloadAction::class)
    }

    private companion object {
        const val TAB_ID = "tab"
    }
}
