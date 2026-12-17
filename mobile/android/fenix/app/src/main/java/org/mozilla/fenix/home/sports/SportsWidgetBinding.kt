/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.sports

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapNotNull
import mozilla.components.browser.state.search.RegionState
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.lib.state.helpers.AbstractBinding
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction.SportsWidgetAction
import org.mozilla.fenix.components.appstate.sports.SportsWidgetState

/**
 * A binding for observing [RegionState] and updating [SportsWidgetState] to determine whether the widget is shown by
 * default.
 *
 * @param browserStore The [BrowserStore] to observe state changes.
 * @param appStore The [AppStore] used to dispatch updates to [SportsWidgetState].
 * @param mainDispatcher The [CoroutineDispatcher] on which the state observation and updates will occur.
 */
class SportsWidgetBinding(
    browserStore: BrowserStore,
    private val appStore: AppStore,
    mainDispatcher: CoroutineDispatcher = Dispatchers.Main,
) : AbstractBinding<BrowserState>(browserStore, mainDispatcher) {
    override suspend fun onState(flow: Flow<BrowserState>) {
        flow
            .mapNotNull { it.search.region }
            .map { SPORTS_WIDGET_DEFAULT_ON_REGIONS.contains(it.home) }
            .distinctUntilChanged()
            .collect {
                appStore.dispatch(SportsWidgetAction.RegionChanged(isInDefaultOnRegion = it))
            }
    }
}
