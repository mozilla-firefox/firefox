/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.concept.engine.Engine
import mozilla.components.feature.customtabs.CustomTabIntentProcessor
import mozilla.components.feature.intent.processing.IntentProcessor
import mozilla.components.feature.intent.processing.TabIntentProcessor
import mozilla.components.feature.pwa.ManifestStorage
import mozilla.components.feature.pwa.intent.WebAppIntentProcessor
import mozilla.components.feature.search.SearchUseCases
import mozilla.components.feature.session.SessionUseCases
import mozilla.components.feature.tabs.CustomTabsUseCases
import mozilla.components.feature.tabs.TabsUseCases
import mozilla.components.feature.webnotifications.WebNotificationIntentProcessor
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.fenix.GleanMetrics.ShortcutsMenu
import org.mozilla.fenix.HomeActivity
import org.mozilla.fenix.customtabs.FennecWebAppIntentProcessor
import org.mozilla.fenix.home.intent.FennecBookmarkShortcutsIntentProcessor
import org.mozilla.fenix.intent.ExternalDeepLinkIntentProcessor
import org.mozilla.fenix.shortcut.StaticShortcutIntentProcessor

/** Component group for miscellaneous components. */
class IntentProcessors(
    private val context: Context,
    private val store: BrowserStore,
    private val sessionUseCases: SessionUseCases,
    private val tabsUseCases: TabsUseCases,
    private val customTabsUseCases: CustomTabsUseCases,
    private val searchUseCases: SearchUseCases,
    private val manifestStorage: ManifestStorage,
    private val engine: Engine,
    private val applicationScope: CoroutineScope,
) {
    /** Provides intent processing functionality for ACTION_VIEW and ACTION_SEND intents. */
    val intentProcessor by lazy {
        TabIntentProcessor(
            store,
            tabsUseCases,
            searchUseCases.newTabSearch,
            isPrivate = false,
            engine = engine,
            applicationScope = applicationScope,
        )
    }

    /** Provides intent processing functionality for ACTION_VIEW and ACTION_SEND intents in private tabs. */
    val privateIntentProcessor by lazy {
        TabIntentProcessor(
            store,
            tabsUseCases,
            searchUseCases.newPrivateTabSearch,
            isPrivate = true,
            engine = engine,
            applicationScope = applicationScope,
        )
    }

    val customTabIntentProcessor: IntentProcessor by lazy {
        CustomTabIntentProcessor(customTabsUseCases.add, context.resources, isPrivate = false)
    }

    val privateCustomTabIntentProcessor: IntentProcessor by lazy {
        CustomTabIntentProcessor(customTabsUseCases.add, context.resources, isPrivate = true)
    }

    /** Processes intents for the Firefox Accounts custom tab, which always loads mobile sites. */
    val authCustomTabIntentProcessor: IntentProcessor by lazy {
        CustomTabIntentProcessor(customTabsUseCases.add, context.resources, isPrivate = false, desktopMode = false)
    }

    /** Processes intents for the Firefox Accounts custom tab in private mode, which always loads mobile sites. */
    val privateAuthCustomTabIntentProcessor: IntentProcessor by lazy {
        CustomTabIntentProcessor(customTabsUseCases.add, context.resources, isPrivate = true, desktopMode = false)
    }

    val externalDeepLinkIntentProcessor by lazy {
        ExternalDeepLinkIntentProcessor()
    }

    val externalAppIntentProcessors by lazy {
        listOf(
            WebAppIntentProcessor(store, customTabsUseCases.addWebApp, sessionUseCases.loadUrl, manifestStorage),
            FennecWebAppIntentProcessor(context, customTabsUseCases, manifestStorage),
        )
    }

    val fennecPageShortcutIntentProcessor by lazy {
        FennecBookmarkShortcutsIntentProcessor(tabsUseCases.addTab)
    }

    val webNotificationsIntentProcessor by lazy {
        WebNotificationIntentProcessor(engine)
    }

    /** Intent processors for the static launcher shortcuts declared in shortcuts.xml. */
    val staticShortcutIntentProcessors by lazy {
        listOf(
            StaticShortcutIntentProcessor(
                StaticShortcutIntentProcessor.ACTION_OPEN_PASSWORD_MANAGER,
                HomeActivity.OPEN_PASSWORD_MANAGER,
            ) {
                ShortcutsMenu.passwordsTapped.record(NoExtras())
            },
            StaticShortcutIntentProcessor(
                StaticShortcutIntentProcessor.ACTION_OPEN_APP_ICON_SETTINGS,
                HomeActivity.OPEN_APP_ICON_SETTINGS,
            ) {
                ShortcutsMenu.appIconTapped.record(NoExtras())
            },
        )
    }
}
