/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.debugsettings.info

import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.feature.ipprotection.store.IPProtectionStore
import mozilla.components.service.nimbus.NimbusApi
import org.mozilla.fenix.utils.Settings

/**
 * Aggregates the [DebugInfoSection]s provided by each [DebugInfoRepository].
 *
 * @param repositories The list of [DebugInfoRepository]s that provides
 */
class DebugInfoProvider(private val repositories: List<DebugInfoRepository>) {

    /** Returns a list of [DebugInfoSection]s to display. */
    suspend fun getDebugInfo(): List<DebugInfoSection> = repositories.map { it.getSection() }

    companion object {

        /**
         * Creates a [DebugInfoProvider] with the default set of [DebugInfoRepository]s.
         *
         * @param settings [Settings] used to check the application shared preferences.
         * @param nimbusApi the [NimbusApi] to use to get the active experiments
         * @param versionName The application version name.
         * @param deviceLocale The BCP-47 language tag of the current locale.
         * @param secretSettingsKeys The list of preference keys declared in secret settings.
         * @param browserStore [BrowserStore] used to read the home search region.
         * @param ipProtectionStore [IPProtectionStore] used to read the eligibility status.
         */
        fun create(
            settings: Settings,
            nimbusApi: NimbusApi,
            versionName: String,
            deviceLocale: String,
            secretSettingsKeys: List<String>,
            browserStore: BrowserStore,
            ipProtectionStore: IPProtectionStore,
        ): DebugInfoProvider =
            DebugInfoProvider(
                repositories =
                    listOf(
                        BuildDebugInfoRepository(versionName),
                        DeviceDebugInfoRepository(localeTag = deviceLocale, browserStore = browserStore),
                        IPProtectionDebugInfoRepository(store = ipProtectionStore),
                        ConfigurationDebugInfoRepository(),
                        NimbusExperimentsDebugInfoRepository(nimbusApi),
                        HomepageDebugInfoRepository(settings),
                        ToolbarDebugInfoRepository(settings),
                        SecretSettingsDebugInfoRepository(
                            preferenceKeys = secretSettingsKeys,
                            settings = settings,
                        ),
                    )
            )
    }
}
