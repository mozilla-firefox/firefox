/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.sports

import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import mozilla.components.browser.state.action.SearchAction
import mozilla.components.browser.state.search.RegionState
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.state.SearchState
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.support.test.middleware.CaptureActionsMiddleware
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.appstate.AppAction.SportsWidgetAction
import org.mozilla.fenix.components.appstate.AppState
import org.robolectric.ParameterizedRobolectricTestRunner

@RunWith(ParameterizedRobolectricTestRunner::class)
class SportsWidgetBindingTest(private val region: String) {

    private val testDispatcher = StandardTestDispatcher()
    private val captureMiddleware = CaptureActionsMiddleware<AppState, AppAction>()
    private val appStore = AppStore(middlewares = listOf(captureMiddleware))

    @Test
    fun `WHEN the user enters a default-on region for the sports widget THEN dispatch RegionChanged with isInDefaultOnRegion true`() =
        runTest(testDispatcher) {
            val browserStore = createBrowserStore(homeRegion = "DE")

            val feature =
                createBinding(
                    browserStore = browserStore,
                    appStore = appStore,
                )

            feature.start()
            testDispatcher.scheduler.advanceUntilIdle()

            captureMiddleware.assertLastAction(SportsWidgetAction.RegionChanged::class) {
                assertFalse(it.isInDefaultOnRegion)
            }

            browserStore.dispatch(
                SearchAction.SetRegionAction(
                    regionState =
                        RegionState(
                            home = region,
                            current = "DE",
                        )
                )
            )
            testDispatcher.scheduler.advanceUntilIdle()

            captureMiddleware.assertLastAction(SportsWidgetAction.RegionChanged::class) {
                assertTrue(it.isInDefaultOnRegion)
            }

            feature.stop()
        }

    @Test
    fun `WHEN the user leaves a default-on region for the sports widget THEN dispatch RegionChanged with isInDefaultOnRegion false`() =
        runTest(testDispatcher) {
            val browserStore = createBrowserStore(homeRegion = region)

            val feature =
                createBinding(
                    browserStore = browserStore,
                    appStore = appStore,
                )

            feature.start()
            testDispatcher.scheduler.advanceUntilIdle()

            captureMiddleware.assertLastAction(SportsWidgetAction.RegionChanged::class) {
                assertTrue(it.isInDefaultOnRegion)
            }

            browserStore.dispatch(
                SearchAction.SetRegionAction(
                    regionState =
                        RegionState(
                            home = "DE",
                            current = "DE",
                        )
                )
            )
            testDispatcher.scheduler.advanceUntilIdle()

            captureMiddleware.assertLastAction(SportsWidgetAction.RegionChanged::class) {
                assertFalse(it.isInDefaultOnRegion)
            }

            feature.stop()
        }

    @Test
    fun `WHEN the binding is stopped THEN region changes are ignored`() =
        runTest(testDispatcher) {
            val browserStore = createBrowserStore(homeRegion = region)

            val feature =
                createBinding(
                    browserStore = browserStore,
                    appStore = appStore,
                )

            feature.start()
            testDispatcher.scheduler.advanceUntilIdle()
            captureMiddleware.reset()

            feature.stop()
            browserStore.dispatch(SearchAction.SetRegionAction(RegionState(home = "DE", current = "DE")))

            testDispatcher.scheduler.advanceUntilIdle()

            captureMiddleware.assertNotDispatched(SportsWidgetAction.RegionChanged::class)
        }

    private fun createBrowserStore(
        homeRegion: String = "DE",
        currentRegion: String = "DE",
    ) =
        BrowserStore(
            initialState =
                BrowserState(
                    search =
                        SearchState(
                            region =
                                RegionState(
                                    home = homeRegion,
                                    current = currentRegion,
                                )
                        )
                )
        )

    private fun createBinding(
        browserStore: BrowserStore,
        appStore: AppStore,
    ) =
        SportsWidgetBinding(
            browserStore = browserStore,
            appStore = appStore,
            mainDispatcher = testDispatcher,
        )

    companion object {
        @JvmStatic
        @ParameterizedRobolectricTestRunner.Parameters(name = "region = {0}")
        fun regions() = SPORTS_WIDGET_DEFAULT_ON_REGIONS
    }
}
