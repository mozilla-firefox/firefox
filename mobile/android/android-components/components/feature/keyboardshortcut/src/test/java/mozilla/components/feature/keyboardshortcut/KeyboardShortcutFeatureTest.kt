/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.keyboardshortcut

import android.view.KeyEvent
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import mozilla.components.browser.state.action.BrowserAction
import mozilla.components.browser.state.action.ContentAction
import mozilla.components.browser.state.action.EngineAction
import mozilla.components.browser.state.engine.EngineMiddleware
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.state.createTab
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.concept.engine.Engine
import mozilla.components.concept.engine.EngineSession
import mozilla.components.concept.engine.EngineSession.LoadUrlFlags
import mozilla.components.feature.session.SessionUseCases
import mozilla.components.support.test.middleware.CaptureActionsMiddleware
import mozilla.components.support.test.mock
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.verify
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class KeyboardShortcutFeatureTest {
    private val testDispatcher = StandardTestDispatcher()

    private fun createStore(
        tabId: String = "tab1",
        engineSession: EngineSession? = null,
        captureMiddleware: CaptureActionsMiddleware<BrowserState, BrowserAction>? = null,
        otherTabId: String? = null,
    ) =
        BrowserStore(
            initialState =
                BrowserState(
                    tabs =
                        listOfNotNull(
                            createTab("https://mozilla.org", id = tabId, engineSession = engineSession),
                            otherTabId?.let { createTab("https://example.org", id = it) },
                        ),
                    selectedTabId = tabId,
                ),
            middleware = listOfNotNull(captureMiddleware) + EngineMiddleware.create(engine = mock<Engine>()),
        )

    private fun ctrlKeyDown(keyCode: Int, extraMeta: Int = 0) =
        KeyEvent(0L, 0L, KeyEvent.ACTION_DOWN, keyCode, 0, KeyEvent.META_CTRL_ON or extraMeta)

    @Test
    fun `WHEN Ctrl+R is pressed THEN reload the selected tab`() =
        runTest(testDispatcher) {
            val middleware = CaptureActionsMiddleware<BrowserState, BrowserAction>()
            val store = createStore(captureMiddleware = middleware)
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()
            middleware.reset()

            store.dispatch(ContentAction.UnhandledKeyEventAction("tab1", ctrlKeyDown(KeyEvent.KEYCODE_R)))
            testDispatcher.scheduler.advanceUntilIdle()

            middleware.assertFirstAction(EngineAction.ReloadAction::class) { action ->
                assertEquals("tab1", action.tabId)
                assertEquals(LoadUrlFlags.none(), action.flags)
            }
        }

    @Test
    fun `WHEN Ctrl+Shift+R is pressed THEN reload the selected tab bypassing the cache`() =
        runTest(testDispatcher) {
            val middleware = CaptureActionsMiddleware<BrowserState, BrowserAction>()
            val store = createStore(captureMiddleware = middleware)
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()
            middleware.reset()

            store.dispatch(
                ContentAction.UnhandledKeyEventAction(
                    "tab1",
                    ctrlKeyDown(KeyEvent.KEYCODE_R, extraMeta = KeyEvent.META_SHIFT_ON),
                )
            )
            testDispatcher.scheduler.advanceUntilIdle()

            middleware.assertFirstAction(EngineAction.ReloadAction::class) { action ->
                assertEquals("tab1", action.tabId)
                assertEquals(LoadUrlFlags.select(LoadUrlFlags.BYPASS_CACHE), action.flags)
            }
        }

    @Test
    fun `WHEN Ctrl+Left bracket is pressed THEN navigate back`() =
        runTest(testDispatcher) {
            val middleware = CaptureActionsMiddleware<BrowserState, BrowserAction>()
            val store = createStore(captureMiddleware = middleware)
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()
            middleware.reset()

            store.dispatch(ContentAction.UnhandledKeyEventAction("tab1", ctrlKeyDown(KeyEvent.KEYCODE_LEFT_BRACKET)))
            testDispatcher.scheduler.advanceUntilIdle()

            middleware.assertFirstAction(EngineAction.GoBackAction::class) { action ->
                assertEquals("tab1", action.tabId)
            }
        }

    @Test
    fun `WHEN Ctrl+Right bracket is pressed THEN navigate forward`() =
        runTest(testDispatcher) {
            val middleware = CaptureActionsMiddleware<BrowserState, BrowserAction>()
            val store = createStore(captureMiddleware = middleware)
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()
            middleware.reset()

            store.dispatch(ContentAction.UnhandledKeyEventAction("tab1", ctrlKeyDown(KeyEvent.KEYCODE_RIGHT_BRACKET)))
            testDispatcher.scheduler.advanceUntilIdle()

            middleware.assertFirstAction(EngineAction.GoForwardAction::class) { action ->
                assertEquals("tab1", action.tabId)
            }
        }

    @Test
    fun `WHEN Ctrl+Period is pressed THEN stop loading`() =
        runTest(testDispatcher) {
            val engineSession = mock<EngineSession>()
            val store = createStore(engineSession = engineSession)
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()

            store.dispatch(ContentAction.UnhandledKeyEventAction("tab1", ctrlKeyDown(KeyEvent.KEYCODE_PERIOD)))
            testDispatcher.scheduler.advanceUntilIdle()

            verify(engineSession).stopLoading()
        }

    @Test
    fun `WHEN the key event action is not ACTION_DOWN THEN no action is taken`() =
        runTest(testDispatcher) {
            val middleware = CaptureActionsMiddleware<BrowserState, BrowserAction>()
            val store = createStore(captureMiddleware = middleware)
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()
            middleware.reset()

            val keyUp = KeyEvent(0L, 0L, KeyEvent.ACTION_UP, KeyEvent.KEYCODE_R, 0, KeyEvent.META_CTRL_ON)
            store.dispatch(ContentAction.UnhandledKeyEventAction("tab1", keyUp))
            testDispatcher.scheduler.advanceUntilIdle()

            middleware.assertNotDispatched(EngineAction.ReloadAction::class)
        }

    @Test
    fun `WHEN the key event is a repeated key THEN no action is taken`() =
        runTest(testDispatcher) {
            val middleware = CaptureActionsMiddleware<BrowserState, BrowserAction>()
            val store = createStore(captureMiddleware = middleware)
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()
            middleware.reset()

            val repeatedKey = KeyEvent(0L, 0L, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_R, 1, KeyEvent.META_CTRL_ON)
            store.dispatch(ContentAction.UnhandledKeyEventAction("tab1", repeatedKey))
            testDispatcher.scheduler.advanceUntilIdle()

            middleware.assertNotDispatched(EngineAction.ReloadAction::class)
        }

    @Test
    fun `WHEN Ctrl is not pressed THEN no action is taken`() =
        runTest(testDispatcher) {
            val middleware = CaptureActionsMiddleware<BrowserState, BrowserAction>()
            val store = createStore(captureMiddleware = middleware)
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()
            middleware.reset()

            val noCtrl = KeyEvent(0L, 0L, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_R, 0, 0)
            store.dispatch(ContentAction.UnhandledKeyEventAction("tab1", noCtrl))
            testDispatcher.scheduler.advanceUntilIdle()

            middleware.assertNotDispatched(EngineAction.ReloadAction::class)
        }

    @Test
    fun `WHEN Ctrl+Alt is pressed THEN no action is taken`() =
        runTest(testDispatcher) {
            val middleware = CaptureActionsMiddleware<BrowserState, BrowserAction>()
            val store = createStore(captureMiddleware = middleware)
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()
            middleware.reset()

            store.dispatch(
                ContentAction.UnhandledKeyEventAction(
                    "tab1",
                    ctrlKeyDown(KeyEvent.KEYCODE_R, extraMeta = KeyEvent.META_ALT_ON),
                )
            )
            testDispatcher.scheduler.advanceUntilIdle()

            middleware.assertNotDispatched(EngineAction.ReloadAction::class)
        }

    @Test
    fun `WHEN Ctrl+Shift+Left bracket is pressed THEN no action is taken`() =
        runTest(testDispatcher) {
            val middleware = CaptureActionsMiddleware<BrowserState, BrowserAction>()
            val store = createStore(captureMiddleware = middleware)
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()
            middleware.reset()

            store.dispatch(
                ContentAction.UnhandledKeyEventAction(
                    "tab1",
                    ctrlKeyDown(KeyEvent.KEYCODE_LEFT_BRACKET, extraMeta = KeyEvent.META_SHIFT_ON),
                )
            )
            testDispatcher.scheduler.advanceUntilIdle()

            middleware.assertNotDispatched(EngineAction.GoBackAction::class)
        }

    @Test
    fun `WHEN feature is stopped THEN key events are no longer processed`() =
        runTest(testDispatcher) {
            val middleware = CaptureActionsMiddleware<BrowserState, BrowserAction>()
            val store = createStore(captureMiddleware = middleware)
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()
            testDispatcher.scheduler.advanceUntilIdle()
            feature.stop()
            middleware.reset()

            store.dispatch(ContentAction.UnhandledKeyEventAction("tab1", ctrlKeyDown(KeyEvent.KEYCODE_R)))
            testDispatcher.scheduler.advanceUntilIdle()

            middleware.assertNotDispatched(EngineAction.ReloadAction::class)
        }

    @Test
    fun `WHEN a key event is processed THEN it is consumed`() =
        runTest(testDispatcher) {
            val middleware = CaptureActionsMiddleware<BrowserState, BrowserAction>()
            val store = createStore(captureMiddleware = middleware)
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()
            middleware.reset()

            store.dispatch(ContentAction.UnhandledKeyEventAction("tab1", ctrlKeyDown(KeyEvent.KEYCODE_R)))
            testDispatcher.scheduler.advanceUntilIdle()

            middleware.assertLastAction(ContentAction.ConsumeUnhandledKeyEventAction::class) { action ->
                assertEquals("tab1", action.tabId)
            }
            assertNull(store.state.tabs.first { it.id == "tab1" }.content.unhandledKeyEvent)
        }

    @Test
    fun `WHEN a key event is not a shortcut THEN it is still consumed`() =
        runTest(testDispatcher) {
            val store = createStore()
            val feature = KeyboardShortcutFeature(store, SessionUseCases(store), mainDispatcher = testDispatcher)
            feature.start()

            val noCtrl = KeyEvent(0L, 0L, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_R, 0, 0)
            store.dispatch(ContentAction.UnhandledKeyEventAction("tab1", noCtrl))
            testDispatcher.scheduler.advanceUntilIdle()

            assertNull(store.state.tabs.first { it.id == "tab1" }.content.unhandledKeyEvent)
        }
}
