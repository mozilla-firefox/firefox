/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.telemetry

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import androidx.test.core.app.ApplicationProvider
import androidx.test.filters.SdkSuppress
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.runs
import kotlin.test.assertNotNull
import kotlinx.coroutines.test.runTest
import mozilla.components.browser.state.action.AppLifecycleAction
import mozilla.components.browser.state.action.BrowserAction
import mozilla.components.browser.state.action.ContentAction
import mozilla.components.browser.state.action.EngineAction
import mozilla.components.browser.state.action.ExtensionsProcessAction
import mozilla.components.browser.state.action.RestoreCompleteAction
import mozilla.components.browser.state.action.TabListAction
import mozilla.components.browser.state.action.TranslationsAction
import mozilla.components.browser.state.engine.EngineMiddleware
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.state.PictureInPictureSession
import mozilla.components.browser.state.state.PictureInPictureWindowState
import mozilla.components.browser.state.state.TabSessionState
import mozilla.components.browser.state.state.createTab
import mozilla.components.browser.state.state.recover.RecoverableTab
import mozilla.components.browser.state.state.recover.TabState
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.concept.engine.Engine
import mozilla.components.concept.engine.media.PictureInPictureVideoDetails
import mozilla.components.concept.engine.translate.TranslationError
import mozilla.components.concept.engine.translate.TranslationOperation
import mozilla.components.feature.tabs.TabsUseCases
import mozilla.components.lib.state.Middleware
import mozilla.components.support.base.android.Clock
import mozilla.components.support.test.robolectric.testContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.Addons
import org.mozilla.fenix.GleanMetrics.EngineTab as EngineMetrics
import org.mozilla.fenix.GleanMetrics.Events
import org.mozilla.fenix.GleanMetrics.Metrics
import org.mozilla.fenix.GleanMetrics.Pip
import org.mozilla.fenix.GleanMetrics.TabsTray
import org.mozilla.fenix.GleanMetrics.Translations
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.fake.FakeMetricController
import org.mozilla.fenix.components.metrics.Event
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.ext.maxActiveTime
import org.mozilla.fenix.helpers.FenixGleanTestRule
import org.mozilla.fenix.utils.Settings
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper

@RunWith(RobolectricTestRunner::class)
class TelemetryMiddlewareTest {

    private lateinit var store: BrowserStore
    private lateinit var appStore: AppStore
    private lateinit var settings: Settings
    private lateinit var telemetryMiddleware: TelemetryMiddleware
    private lateinit var tabsUseCases: TabsUseCases

    @get:Rule val gleanRule = FenixGleanTestRule(ApplicationProvider.getApplicationContext())

    private val clock = FakeClock()
    private val metrics = FakeMetricController()

    @Before
    fun setUp() {
        Clock.delegate = clock
        settings = Settings(testContext)
        telemetryMiddleware =
            TelemetryMiddleware(
                context = testContext,
                settings = settings,
                metrics = metrics,
            )
        val engine: Engine = mockk()
        every { engine.enableExtensionProcessSpawning() } just runs
        every { engine.disableExtensionProcessSpawning() } just runs
        every { engine.getSupportedTranslationLanguages(any(), any()) } just runs
        every { engine.isTranslationsEngineSupported(any(), any()) } just runs
        every { engine.createSession(any(), any()) } returns mockk(relaxed = true)

        store =
            BrowserStore(
                middleware = listOf(telemetryMiddleware) + EngineMiddleware.create(engine),
                initialState = BrowserState(),
            )
        appStore = AppStore()
        every { testContext.components.appStore } returns appStore
        tabsUseCases = TabsUseCases(store)
    }

    @After
    fun tearDown() {
        Clock.reset()
    }

    private fun createInactiveTab(url: String, private: Boolean = false): TabSessionState {
        val inactiveSince = System.currentTimeMillis() - maxActiveTime - 1000L
        return createTab(url, private = private, lastAccess = inactiveSince, createdAt = inactiveSince)
    }

    @Test
    fun `WHEN a tab is added THEN the open tab count is updated`() = runTest {
        assertEquals(0, settings.openTabsCount)
        assertNull(Metrics.hasOpenTabs.testGetValue())

        store.dispatch(TabListAction.AddTabAction(createTab("https://mozilla.org")))
        assertEquals(1, settings.openTabsCount)

        assertTrue(Metrics.hasOpenTabs.testGetValue()!!)
    }

    @Test
    fun `WHEN a private tab is added THEN the open tab count is not updated`() = runTest {
        assertEquals(0, settings.openTabsCount)
        assertNull(Metrics.hasOpenTabs.testGetValue())

        store.dispatch(TabListAction.AddTabAction(createTab("https://mozilla.org", private = true)))

        assertEquals(0, settings.openTabsCount)

        assertFalse(Metrics.hasOpenTabs.testGetValue()!!)
    }

    @Test
    fun `WHEN multiple tabs are added THEN the open tab count is updated`() = runTest {
        assertEquals(0, settings.openTabsCount)
        assertNull(Metrics.hasOpenTabs.testGetValue())

        store.dispatch(
            TabListAction.AddMultipleTabsAction(
                listOf(
                    createTab("https://mozilla.org"),
                    createTab("https://firefox.com"),
                )
            )
        )

        assertEquals(2, settings.openTabsCount)

        assertTrue(Metrics.hasOpenTabs.testGetValue()!!)
    }

    @Test
    fun `WHEN a tab is removed THEN the open tab count is updated`() = runTest {
        assertNull(Metrics.hasOpenTabs.testGetValue())

        store.dispatch(
            TabListAction.AddMultipleTabsAction(
                listOf(
                    createTab(id = "1", url = "https://mozilla.org"),
                    createTab(id = "2", url = "https://firefox.com"),
                )
            )
        )
        assertEquals(2, settings.openTabsCount)

        store.dispatch(TabListAction.RemoveTabAction("1"))
        assertEquals(1, settings.openTabsCount)

        assertTrue(Metrics.hasOpenTabs.testGetValue()!!)
    }

    @Test
    fun `WHEN all tabs are removed THEN the open tab count is updated`() = runTest {
        assertNull(Metrics.hasOpenTabs.testGetValue())

        store.dispatch(
            TabListAction.AddMultipleTabsAction(
                listOf(
                    createTab("https://mozilla.org"),
                    createTab("https://firefox.com"),
                )
            )
        )
        assertEquals(2, settings.openTabsCount)

        assertTrue(Metrics.hasOpenTabs.testGetValue()!!)

        store.dispatch(TabListAction.RemoveAllTabsAction())
        assertEquals(0, settings.openTabsCount)

        assertFalse(Metrics.hasOpenTabs.testGetValue()!!)
    }

    @Test
    fun `WHEN all normal tabs are removed THEN the open tab count is updated`() = runTest {
        assertNull(Metrics.hasOpenTabs.testGetValue())

        store.dispatch(
            TabListAction.AddMultipleTabsAction(
                listOf(
                    createTab("https://mozilla.org"),
                    createTab("https://firefox.com"),
                    createTab("https://getpocket.com", private = true),
                )
            )
        )
        assertEquals(2, settings.openTabsCount)
        assertTrue(Metrics.hasOpenTabs.testGetValue()!!)

        store.dispatch(TabListAction.RemoveAllNormalTabsAction)
        assertEquals(0, settings.openTabsCount)
        assertFalse(Metrics.hasOpenTabs.testGetValue()!!)
    }

    @Test
    fun `GIVEN a mix of normal and private inactive tabs WHEN all normal tabs are removed THEN the inactive tabs removed event counts only normal inactive tabs`() =
        runTest {
            val privateInactiveTab = createInactiveTab("https://example.com", private = true)
            store.dispatch(
                TabListAction.AddMultipleTabsAction(
                    listOf(
                        createTab("https://mozilla.org"),
                        createInactiveTab("https://firefox.com"),
                        createInactiveTab("https://getpocket.com"),
                        privateInactiveTab,
                    )
                )
            )
            assertNull(TabsTray.inactiveTabsRemoved.testGetValue())

            store.dispatch(TabListAction.RemoveAllNormalTabsAction)

            assertEquals(listOf(privateInactiveTab.id), store.state.tabs.map { it.id })
            val event = TabsTray.inactiveTabsRemoved.testGetValue()!!.single()
            assertEquals("remove_all_normal", event.extra!!["action_type"])
            assertEquals("2", event.extra!!["count"])
        }

    @Test
    fun `GIVEN only active tabs WHEN all normal tabs are removed THEN no inactive tabs removed event is recorded`() =
        runTest {
            store.dispatch(
                TabListAction.AddMultipleTabsAction(
                    listOf(
                        createTab("https://mozilla.org"),
                        createInactiveTab("https://example.com", private = true),
                    )
                )
            )

            store.dispatch(TabListAction.RemoveAllNormalTabsAction)

            assertNull(TabsTray.inactiveTabsRemoved.testGetValue())
        }

    @Test
    fun `GIVEN inactive tabs WHEN a later middleware swallows the remove all normal tabs action THEN no inactive tabs removed event is recorded`() =
        runTest {
            val swallowingMiddleware: Middleware<BrowserState, BrowserAction> = { _, _, _ -> }
            val inactiveTab = createInactiveTab("https://firefox.com")
            val storeWithSwallowingMiddleware =
                BrowserStore(
                    initialState = BrowserState(tabs = listOf(inactiveTab)),
                    middleware = listOf(telemetryMiddleware, swallowingMiddleware),
                )

            storeWithSwallowingMiddleware.dispatch(TabListAction.RemoveAllNormalTabsAction)

            assertEquals(listOf(inactiveTab.id), storeWithSwallowingMiddleware.state.tabs.map { it.id })
            assertNull(TabsTray.inactiveTabsRemoved.testGetValue())
        }

    @Test
    fun `WHEN tabs are restored THEN the open tab count is updated`() = runTest {
        assertEquals(0, settings.openTabsCount)
        assertNull(Metrics.hasOpenTabs.testGetValue())

        val tabsToRestore =
            listOf(
                RecoverableTab(null, TabState(url = "https://mozilla.org", id = "1")),
                RecoverableTab(null, TabState(url = "https://firefox.com", id = "2")),
            )

        store.dispatch(
            TabListAction.RestoreAction(
                tabs = tabsToRestore,
                restoreLocation = TabListAction.RestoreAction.RestoreLocation.BEGINNING,
            )
        )
        assertEquals(2, settings.openTabsCount)

        assertTrue(Metrics.hasOpenTabs.testGetValue()!!)
    }

    @Test
    fun `GIVEN a normal page is loading WHEN loading is complete THEN we record a UriOpened event`() = runTest {
        val tab = createTab(id = "1", url = "https://mozilla.org")
        assertNull(Events.normalAndPrivateUriCount.testGetValue())

        store.dispatch(TabListAction.AddTabAction(tab))
        store.dispatch(ContentAction.UpdateLoadingStateAction(tab.id, true))
        assertNull(Events.normalAndPrivateUriCount.testGetValue())

        store.dispatch(ContentAction.UpdateLoadingStateAction(tab.id, false))
        val count = Events.normalAndPrivateUriCount.testGetValue()!!
        assertEquals(1u, count)
    }

    @Test
    fun `GIVEN a private page is loading WHEN loading is complete THEN we record a UriOpened event`() = runTest {
        val tab = createTab(id = "1", url = "https://mozilla.org", private = true)
        assertNull(Events.normalAndPrivateUriCount.testGetValue())

        store.dispatch(TabListAction.AddTabAction(tab))
        store.dispatch(ContentAction.UpdateLoadingStateAction(tab.id, true))
        assertNull(Events.normalAndPrivateUriCount.testGetValue())

        store.dispatch(ContentAction.UpdateLoadingStateAction(tab.id, false))
        val count = Events.normalAndPrivateUriCount.testGetValue()!!
        assertEquals(1u, count)
    }

    @Test
    @Config(sdk = [Build.VERSION_CODES.R])
    fun `WHEN tabs gets killed THEN middleware sends an event`() = runTest {
        store.dispatch(
            TabListAction.RestoreAction(
                listOf(
                    RecoverableTab(
                        null,
                        TabState(url = "https://www.mozilla.org", id = "foreground"),
                    ),
                    RecoverableTab(
                        null,
                        TabState(
                            url = "https://getpocket.com",
                            id = "background_pocket",
                            hasFormData = true,
                        ),
                    ),
                ),
                selectedTabId = "foreground",
                restoreLocation = TabListAction.RestoreAction.RestoreLocation.BEGINNING,
            )
        )

        assertNull(EngineMetrics.tabKilled.testGetValue())

        store.dispatch(EngineAction.KillEngineSessionAction("background_pocket"))

        assertEquals(1, EngineMetrics.tabKilled.testGetValue()?.size)
        EngineMetrics.tabKilled.testGetValue()?.get(0)?.extra?.also {
            assertEquals("false", it["foreground_tab"])
            assertEquals("true", it["had_form_data"])
            assertEquals("true", it["app_foreground"])
            assertEquals("false", it["in_pip"])
        }

        appStore.dispatch(AppAction.AppLifecycleAction.PauseAction)

        store.dispatch(EngineAction.KillEngineSessionAction("foreground"))

        assertEquals(2, EngineMetrics.tabKilled.testGetValue()?.size)
        EngineMetrics.tabKilled.testGetValue()?.get(1)?.extra?.also {
            assertEquals("true", it["foreground_tab"])
            assertEquals("false", it["had_form_data"])
            assertEquals("false", it["app_foreground"])
        }
    }

    @Test
    @Config(sdk = [Build.VERSION_CODES.R])
    fun `GIVEN a tab in session picture-in-picture mode WHEN it gets killed THEN in_pip is true`() = runTest {
        val tab = createTab(id = "tab", url = "https://mozilla.org")
        val store =
            BrowserStore(
                middleware = listOf(telemetryMiddleware),
                initialState = BrowserState(tabs = listOf(tab)),
            )

        store.dispatch(ContentAction.PictureInPictureChangedAction(tab.id, true))
        store.dispatch(EngineAction.KillEngineSessionAction(tab.id))

        assertEquals(1, EngineMetrics.tabKilled.testGetValue()?.size)
        EngineMetrics.tabKilled.testGetValue()?.get(0)?.extra?.also {
            assertEquals("true", it["in_pip"])
        }
    }

    @Test
    @Config(sdk = [Build.VERSION_CODES.R])
    fun `GIVEN a tab with a picture-in-picture window WHEN it gets killed THEN in_pip is true`() = runTest {
        val tab = createTab(id = "tab", url = "https://mozilla.org")
        val store =
            BrowserStore(
                middleware = listOf(telemetryMiddleware),
                initialState =
                    BrowserState(
                        tabs = listOf(tab),
                        pictureInPictureWindow = pictureInPictureWindowFor(tab.id),
                    ),
            )

        store.dispatch(EngineAction.KillEngineSessionAction(tab.id))

        assertEquals(1, EngineMetrics.tabKilled.testGetValue()?.size)
        EngineMetrics.tabKilled.testGetValue()?.get(0)?.extra?.also {
            assertEquals("true", it["in_pip"])
        }
    }

    @Test
    @Config(sdk = [Build.VERSION_CODES.R])
    fun `GIVEN another tab has a picture-in-picture window WHEN a tab gets killed THEN in_pip is false`() = runTest {
        val tab = createTab(id = "tab", url = "https://mozilla.org")
        val pipTab = createTab(id = "pip_tab", url = "https://example.com")
        val store =
            BrowserStore(
                middleware = listOf(telemetryMiddleware),
                initialState =
                    BrowserState(
                        tabs = listOf(tab, pipTab),
                        pictureInPictureWindow = pictureInPictureWindowFor(pipTab.id),
                    ),
            )

        store.dispatch(EngineAction.KillEngineSessionAction(tab.id))

        assertEquals(1, EngineMetrics.tabKilled.testGetValue()?.size)
        EngineMetrics.tabKilled.testGetValue()?.get(0)?.extra?.also {
            assertEquals("false", it["in_pip"])
        }
    }

    private fun pictureInPictureWindowFor(tabId: String) =
        PictureInPictureWindowState(
            session =
                PictureInPictureSession(
                    tabId = tabId,
                    engineSession = mockk(),
                    videoDetails = PictureInPictureVideoDetails(videoWidth = 1920, videoHeight = 1080),
                )
        )

    @Test
    fun `GIVEN the request to check for form data WHEN it fails THEN telemetry is sent`() = runTest {
        assertNull(Events.formDataFailure.testGetValue())

        store.dispatch(
            ContentAction.CheckForFormDataExceptionAction(
                "1",
                RuntimeException("session form data request failed"),
            )
        )

        // Wait for the main looper to process the re-thrown exception.
        ShadowLooper.idleMainLooper()

        assertNotNull(Events.formDataFailure.testGetValue())
    }

    @Test
    @Config(sdk = [Build.VERSION_CODES.R])
    fun `GIVEN an existing tab WHEN its process is killed and it reloads THEN telemetry is sent with content_process_kill reason`() =
        runTest {
            val tabId = "test-tab-id"

            store.dispatch(
                TabListAction.AddTabAction(
                    createTab(
                        id = tabId,
                        url = "https://firefox.com",
                    )
                )
            )

            store.dispatch(EngineAction.KillEngineSessionAction(tabId))
            assertTrue(store.state.recentlyKilledTabs.contains(tabId))

            store.dispatch(EngineAction.CreateEngineSessionAction(tabId))

            ShadowLooper.idleMainLooper()

            val recordedEvents = EngineMetrics.reloaded.testGetValue()
            assertNotNull(recordedEvents)
            assertEquals(1, recordedEvents.size)
            assertEquals("-1", recordedEvents[0].extra?.get("duration_since_last_visible_seconds"))
            assertEquals("content_process_kill", recordedEvents[0].extra?.get("reason"))

            assertFalse(store.state.recentlyKilledTabs.contains(tabId))
        }

    @Test
    @Config(sdk = [Build.VERSION_CODES.R])
    fun `GIVEN a tab with a known lastVisibleAt WHEN it reloads THEN duration_since_last_visible_seconds is correct`() =
        runTest {
            val tabId = "test-tab-id"
            val lastVisibleAt = System.currentTimeMillis() - 300_000L

            store.dispatch(
                TabListAction.AddTabAction(
                    createTab(id = tabId, url = "https://firefox.com", lastVisibleAt = lastVisibleAt)
                )
            )

            store.dispatch(EngineAction.KillEngineSessionAction(tabId))
            store.dispatch(EngineAction.CreateEngineSessionAction(tabId))

            ShadowLooper.idleMainLooper()

            val recordedEvents = EngineMetrics.reloaded.testGetValue()
            assertNotNull(recordedEvents)
            val duration = recordedEvents[0].extra?.get("duration_since_last_visible_seconds")?.toInt()
            assertNotNull(duration)
            assertTrue("Expected ~300s, got $duration", duration in 298..305)
        }

    @Test
    @Config(sdk = [Build.VERSION_CODES.R])
    fun `GIVEN a tab with lastVisibleAt of 0 WHEN it reloads THEN duration_since_last_visible_seconds is -1`() =
        runTest {
            val tabId = "test-tab-id"

            store.dispatch(
                TabListAction.AddTabAction(createTab(id = tabId, url = "https://firefox.com", lastVisibleAt = 0L))
            )

            store.dispatch(EngineAction.KillEngineSessionAction(tabId))
            store.dispatch(EngineAction.CreateEngineSessionAction(tabId))

            ShadowLooper.idleMainLooper()

            val recordedEvents = EngineMetrics.reloaded.testGetValue()
            assertNotNull(recordedEvents)
            assertEquals("-1", recordedEvents[0].extra?.get("duration_since_last_visible_seconds"))
        }

    @Test
    @Config(sdk = [Build.VERSION_CODES.R])
    fun `GIVEN a background tab switched away 20min ago and a foreground tab backgrounded 10min ago WHEN both are killed and reloaded THEN each records its own duration`() =
        runTest {
            val switchedTabId = "switched-tab"
            val foregroundTabId = "foreground-tab"
            val now = System.currentTimeMillis()
            // Switched-away tab was last visible 20 minutes ago.
            val switchedTabLastVisibleAt = now - 20 * 60 * 1000L
            // Foreground tab was last visible 10 minutes ago (when app was backgrounded).
            val foregroundTabLastVisibleAt = now - 10 * 60 * 1000L

            store.dispatch(
                TabListAction.AddTabAction(
                    createTab(id = switchedTabId, url = "https://mozilla.org", lastVisibleAt = switchedTabLastVisibleAt)
                )
            )
            store.dispatch(
                TabListAction.AddTabAction(
                    createTab(
                        id = foregroundTabId,
                        url = "https://firefox.com",
                        lastVisibleAt = foregroundTabLastVisibleAt,
                    )
                )
            )

            store.dispatch(EngineAction.KillEngineSessionAction(switchedTabId))
            store.dispatch(EngineAction.KillEngineSessionAction(foregroundTabId))

            // Reload switched tab first, then foreground tab.
            store.dispatch(EngineAction.CreateEngineSessionAction(switchedTabId))
            store.dispatch(EngineAction.CreateEngineSessionAction(foregroundTabId))

            ShadowLooper.idleMainLooper()

            val recordedEvents = EngineMetrics.reloaded.testGetValue()
            assertNotNull(recordedEvents)
            assertEquals(2, recordedEvents.size)

            // Events are recorded in dispatch order: switched tab first, foreground tab second.
            val switchedDuration = recordedEvents[0].extra?.get("duration_since_last_visible_seconds")?.toInt()
            val foregroundDuration = recordedEvents[1].extra?.get("duration_since_last_visible_seconds")?.toInt()

            assertNotNull(switchedDuration)
            assertNotNull(foregroundDuration)
            // Switched tab: ~1200s (20 min)
            assertTrue("Expected ~1200s, got $switchedDuration", switchedDuration in 1198..1205)
            // Foreground tab: ~600s (10 min)
            assertTrue("Expected ~600s, got $foregroundDuration", foregroundDuration in 598..605)
            // The switched-away tab always has a longer duration than the foregrounded one.
            assertTrue(switchedDuration > foregroundDuration)
        }

    @Test
    @Config(sdk = [Build.VERSION_CODES.R])
    fun `GIVEN a tab restored from a previous session WHEN its engine session is created THEN telemetry is sent with app_session_restore reason`() =
        runTest {
            val tabId = "test-tab-id"

            store.dispatch(
                TabListAction.RestoreAction(
                    tabs = listOf(RecoverableTab(null, TabState(url = "https://firefox.com", id = tabId))),
                    restoreLocation = TabListAction.RestoreAction.RestoreLocation.BEGINNING,
                )
            )
            store.dispatch(RestoreCompleteAction)

            store.dispatch(EngineAction.CreateEngineSessionAction(tabId))

            ShadowLooper.idleMainLooper()

            val recordedEvents = EngineMetrics.reloaded.testGetValue()
            assertNotNull(recordedEvents)
            assertEquals(1, recordedEvents.size)
            assertEquals("app_session_restore", recordedEvents[0].extra?.get("reason"))
        }

    @Test
    @SdkSuppress(minSdkVersion = Build.VERSION_CODES.R)
    fun `GIVEN AMS getHistoricalProcessExitReasons throws WHEN tabs are restored THEN we do not crash`() = runTest {
        val tabId = "test-tab-id"
        val throwingContext = mockk<Context>(relaxed = true)
        val throwingActivityManager = mockk<ActivityManager>()
        every { throwingContext.getSystemService(Context.ACTIVITY_SERVICE) } returns throwingActivityManager
        every {
            throwingActivityManager.getHistoricalProcessExitReasons(any(), any(), any())
        } throws IllegalArgumentException("simulated OEM AMS bug 2072086")

        val hardenedMiddleware =
            TelemetryMiddleware(
                context = throwingContext,
                settings = settings,
                metrics = metrics,
            )
        val engine: Engine = mockk(relaxed = true)
        every { engine.createSession(any(), any()) } returns mockk(relaxed = true)
        val hardenedStore =
            BrowserStore(
                middleware = listOf(hardenedMiddleware) + EngineMiddleware.create(engine),
                initialState = BrowserState(),
            )

        // Must not throw — this is the crash under bug 2072086.
        hardenedStore.dispatch(
            TabListAction.RestoreAction(
                tabs = listOf(RecoverableTab(null, TabState(url = "https://firefox.com", id = tabId))),
                restoreLocation = TabListAction.RestoreAction.RestoreLocation.BEGINNING,
            )
        )
        hardenedStore.dispatch(RestoreCompleteAction)
        hardenedStore.dispatch(EngineAction.CreateEngineSessionAction(tabId))

        ShadowLooper.idleMainLooper()

        // Cannot-confirm falls back to conservative default: treat as unexpected → record metric.
        val recordedEvents = EngineMetrics.reloaded.testGetValue()
        assertNotNull(recordedEvents)
        assertEquals("app_session_restore", recordedEvents[0].extra?.get("reason"))
    }

    @Test
    @Config(sdk = [Build.VERSION_CODES.R])
    fun `GIVEN last exit was user-requested WHEN tabs are restored THEN reloaded metric is NOT recorded`() = runTest {
        val tabId = "test-tab-id"
        val activityManager = testContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val exitInfo = mockk<ApplicationExitInfo>()
        every { exitInfo.reason } returns ApplicationExitInfo.REASON_USER_REQUESTED
        every { exitInfo.processName } returns testContext.packageName
        shadowOf(activityManager).addApplicationExitInfo(exitInfo)

        store.dispatch(
            TabListAction.RestoreAction(
                tabs = listOf(RecoverableTab(null, TabState(url = "https://firefox.com", id = tabId))),
                restoreLocation = TabListAction.RestoreAction.RestoreLocation.BEGINNING,
            )
        )
        store.dispatch(RestoreCompleteAction)
        store.dispatch(EngineAction.CreateEngineSessionAction(tabId))

        ShadowLooper.idleMainLooper()

        assertTrue(EngineMetrics.reloaded.testGetValue().isNullOrEmpty())
    }

    @Test
    @Config(sdk = [Build.VERSION_CODES.Q])
    fun `GIVEN API below 30 WHEN tabs are restored THEN reloaded metric is NOT recorded`() = runTest {
        val tabId = "test-tab-id"

        store.dispatch(
            TabListAction.RestoreAction(
                tabs = listOf(RecoverableTab(null, TabState(url = "https://firefox.com", id = tabId))),
                restoreLocation = TabListAction.RestoreAction.RestoreLocation.BEGINNING,
            )
        )
        store.dispatch(RestoreCompleteAction)
        store.dispatch(EngineAction.CreateEngineSessionAction(tabId))

        ShadowLooper.idleMainLooper()

        assertTrue(EngineMetrics.reloaded.testGetValue().isNullOrEmpty())
    }

    @Test
    @Config(sdk = [Build.VERSION_CODES.Q])
    fun `GIVEN API below 30 WHEN a tab is killed THEN tab_killed metric is NOT recorded`() = runTest {
        val tabId = "test-tab-id"

        store.dispatch(TabListAction.AddTabAction(createTab(id = tabId, url = "https://firefox.com")))
        store.dispatch(EngineAction.KillEngineSessionAction(tabId))

        ShadowLooper.idleMainLooper()

        assertTrue(EngineMetrics.tabKilled.testGetValue().isNullOrEmpty())
    }

    @Test
    fun `GIVEN a tab that was not recently killed WHEN it reloads THEN telemetry is NOT sent`() = runTest {
        val tabId = "test-tab-id"

        store.dispatch(TabListAction.AddTabAction(createTab(id = tabId, url = "https://firefox.com")))

        store.dispatch(EngineAction.CreateEngineSessionAction(tabId))

        ShadowLooper.idleMainLooper()

        val recordedEvents = EngineMetrics.reloaded.testGetValue()
        assertTrue(recordedEvents.isNullOrEmpty())
    }

    @Test
    fun `GIVEN a tab that is killed multiple times WHEN checking recentlyKilledTabs THEN it only appears once`() =
        runTest {
            val tabId = "test-tab-id"

            store.dispatch(EngineAction.KillEngineSessionAction(tabId))
            store.dispatch(EngineAction.KillEngineSessionAction(tabId))

            assertEquals(1, store.state.recentlyKilledTabs.count { it == tabId })
        }

    @Test
    fun `GIVEN more than 50 tabs are killed WHEN checking recentlyKilledTabs THEN it does not exceed 50`() = runTest {
        repeat(51) { i ->
            val tab = createTab("https://www.mozilla.org")
            store.dispatch(TabListAction.AddTabAction(tab))
            store.dispatch(EngineAction.KillEngineSessionAction(tab.id))
        }

        assertEquals(50, store.state.recentlyKilledTabs.size)
    }

    @Test
    @Config(sdk = [Build.VERSION_CODES.R])
    fun `GIVEN 50 killed tabs WHEN another killed tab is reloaded THEN oldest tab is removed and reloaded tab is recorded`() =
        runTest {
            val oldestTabId = "tab-id-0"
            val newTabId = "new-tab-id"

            // Fill recentlyKilledTabs with 50 entries and verify max limit is reached
            repeat(50) { i ->
                val tabId = "tab-id-$i"
                store.dispatch(
                    TabListAction.AddTabAction(
                        createTab(
                            id = tabId,
                            url = "https://example.com/$i",
                        )
                    )
                )
                store.dispatch(EngineAction.KillEngineSessionAction(tabId))
            }
            assertTrue(store.state.recentlyKilledTabs.contains(oldestTabId))
            assertEquals(50, store.state.recentlyKilledTabs.size)

            // Kill one more tab and verify oldest tab is removed
            store.dispatch(
                TabListAction.AddTabAction(
                    createTab(
                        id = newTabId,
                        url = "https://example.com/$newTabId",
                    )
                )
            )
            store.dispatch(EngineAction.KillEngineSessionAction(newTabId))
            assertFalse(store.state.recentlyKilledTabs.contains(oldestTabId))
            assertTrue(store.state.recentlyKilledTabs.contains(newTabId))
            assertEquals(50, store.state.recentlyKilledTabs.size)

            // Verify the reload of the newest tab was recorded with process_kill reason
            val recordedEventsBefore = EngineMetrics.reloaded.testGetValue()?.size ?: 0
            store.dispatch(EngineAction.CreateEngineSessionAction(newTabId))
            ShadowLooper.idleMainLooper()
            val recordedEventsAfter = EngineMetrics.reloaded.testGetValue()
            assertNotNull(recordedEventsAfter)
            assertEquals(recordedEventsBefore + 1, recordedEventsAfter.size)
            assertEquals("content_process_kill", recordedEventsAfter.last().extra?.get("reason"))
        }

    @Test
    fun `WHEN uri loaded to engine THEN matching event is sent to metrics`() = runTest {
        store.dispatch(EngineAction.LoadUrlAction("", ""))

        assertTrue(metrics.trackedEvents.contains(Event.GrowthData.ConversionEvent3))
    }

    @Test
    fun `WHEN EnabledAction is dispatched THEN enable the process spawning`() = runTest {
        assertNull(Addons.extensionsProcessUiRetry.testGetValue())
        assertNull(Addons.extensionsProcessUiDisable.testGetValue())

        store.dispatch(ExtensionsProcessAction.EnabledAction)

        assertEquals(1u, Addons.extensionsProcessUiRetry.testGetValue())
        assertNull(Addons.extensionsProcessUiDisable.testGetValue())
    }

    @Test
    fun `WHEN DisabledAction is dispatched THEN disable the process spawning`() = runTest {
        assertNull(Addons.extensionsProcessUiRetry.testGetValue())
        assertNull(Addons.extensionsProcessUiDisable.testGetValue())

        store.dispatch(ExtensionsProcessAction.DisabledAction)

        assertEquals(1u, Addons.extensionsProcessUiDisable.testGetValue())
        assertNull(Addons.extensionsProcessUiRetry.testGetValue())
    }

    @Test
    fun `WHEN TranslateAction is dispatched THEN update telemetry`() = runTest {
        assertNull(Translations.translateRequested.testGetValue())

        store.dispatch(
            TranslationsAction.TranslateAction(
                tabId = "1",
                fromLanguage = "en",
                toLanguage = "es",
                options = null,
            )
        )

        val telemetry = Translations.translateRequested.testGetValue()?.firstOrNull()
        assertEquals("es", telemetry?.extra?.get("to_language"))
        assertEquals("en", telemetry?.extra?.get("from_language"))
    }

    @Test
    fun `WHEN TranslateSuccessAction is dispatched THEN update telemetry`() = runTest {
        assertNull(Translations.translateSuccess.testGetValue())

        // Shouldn't record other operations
        store.dispatch(
            TranslationsAction.TranslateSuccessAction(
                tabId = "1",
                operation = TranslationOperation.FETCH_SUPPORTED_LANGUAGES,
            )
        )
        assertNull(Translations.translateSuccess.testGetValue())

        // Should record translate operations
        store.dispatch(
            TranslationsAction.TranslateSuccessAction(
                tabId = "1",
                operation = TranslationOperation.TRANSLATE,
            )
        )

        val telemetry = Translations.translateSuccess.testGetValue()?.firstOrNull()
        assertNotNull(telemetry)
    }

    @Test
    fun `WHEN TranslateExceptionAction for Translate operation is dispatched THEN update telemetry`() = runTest {
        assertNull(Translations.translateFailed.testGetValue())

        // Shouldn't record other operations
        store.dispatch(
            TranslationsAction.TranslateExceptionAction(
                tabId = "1",
                operation = TranslationOperation.FETCH_SUPPORTED_LANGUAGES,
                translationError = TranslationError.UnknownError(IllegalStateException()),
            )
        )
        assertNull(Translations.translateFailed.testGetValue())

        // Should record translate operations
        store.dispatch(
            TranslationsAction.TranslateExceptionAction(
                tabId = "1",
                operation = TranslationOperation.TRANSLATE,
                translationError = TranslationError.CouldNotTranslateError(null),
            )
        )

        val telemetry = Translations.translateFailed.testGetValue()?.firstOrNull()
        assertEquals(
            TranslationError.CouldNotTranslateError(cause = null).errorName,
            telemetry?.extra?.get("error"),
        )
    }

    @Test
    fun `WHEN SetEngineSupportedAction is dispatched AND unsupported THEN update telemetry`() = runTest {
        assertNull(Translations.engineUnsupported.testGetValue())

        store.dispatch(TranslationsAction.SetEngineSupportedAction(isEngineSupported = false))

        assertNotNull(Translations.engineUnsupported.testGetValue())
    }

    @Test
    fun `WHEN Firefox resumes while a picture-in-picture window is open THEN record firefox foregrounded`() {
        val store =
            BrowserStore(
                middleware = listOf(telemetryMiddleware),
                initialState =
                    BrowserState(
                        pictureInPictureWindow =
                            PictureInPictureWindowState(
                                session =
                                    PictureInPictureSession(
                                        tabId = "tab",
                                        engineSession = mockk(),
                                        videoDetails =
                                            PictureInPictureVideoDetails(videoWidth = 1920, videoHeight = 1080),
                                    )
                            )
                    ),
            )

        store.dispatch(AppLifecycleAction.ResumeAction)

        assertEquals(1, Pip.appForegrounded.testGetValue()?.size)
    }

    @Test
    fun `WHEN Firefox resumes without a picture-in-picture window THEN do not record firefox foregrounded`() {
        store.dispatch(AppLifecycleAction.ResumeAction)

        assertNull(Pip.appForegrounded.testGetValue())
    }
}

internal class FakeClock : Clock.Delegate {
    var elapsedTime: Long = 0

    override fun elapsedRealtime(): Long = elapsedTime
}
