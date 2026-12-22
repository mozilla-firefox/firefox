/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components

import android.content.Context
import android.content.res.Configuration
import androidx.annotation.VisibleForTesting
import androidx.core.content.ContextCompat
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import mozilla.components.browser.domains.autocomplete.BaseDomainAutocompleteProvider
import mozilla.components.browser.domains.autocomplete.ShippedDomainsProvider
import mozilla.components.browser.engine.gecko.GeckoEngine
import mozilla.components.browser.engine.gecko.fetch.GeckoViewFetchClient
import mozilla.components.browser.engine.gecko.permission.GeckoSitePermissionsStorage
import mozilla.components.browser.engine.gecko.util.EngineDownloadDelegate
import mozilla.components.browser.icons.BrowserIcons
import mozilla.components.browser.session.storage.SessionStorage
import mozilla.components.browser.state.engine.EngineMiddleware
import mozilla.components.browser.state.engine.middleware.SessionPrioritizationMiddleware
import mozilla.components.browser.state.engine.middleware.TranslationsMiddleware
import mozilla.components.browser.state.selector.findTabOrCustomTab
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.browser.storage.sync.PlacesBookmarksStorage
import mozilla.components.browser.storage.sync.PlacesHistoryStorage
import mozilla.components.browser.storage.sync.RemoteTabsStorage
import mozilla.components.browser.thumbnails.ThumbnailsMiddleware
import mozilla.components.browser.thumbnails.storage.ThumbnailStorage
import mozilla.components.concept.base.crash.CrashReporting
import mozilla.components.concept.engine.DefaultSettings
import mozilla.components.concept.engine.Engine
import mozilla.components.concept.engine.fission.WebContentIsolationStrategy
import mozilla.components.concept.engine.mediaquery.PreferredColorScheme
import mozilla.components.concept.fetch.Client
import mozilla.components.feature.automotive.CarUxRestrictionsFeature
import mozilla.components.feature.awesomebar.provider.SessionAutocompleteProvider
import mozilla.components.feature.customtabs.store.CustomTabsServiceStore
import mozilla.components.feature.downloads.DefaultFileSizeFormatter
import mozilla.components.feature.downloads.DownloadEstimator
import mozilla.components.feature.downloads.DownloadMiddleware
import mozilla.components.feature.downloads.FileSizeFormatter
import mozilla.components.feature.fxsuggest.facts.FxSuggestFactsMiddleware
import mozilla.components.feature.logins.exceptions.LoginExceptionStorage
import mozilla.components.feature.media.MediaSessionFeature
import mozilla.components.feature.media.middleware.LastMediaAccessMiddleware
import mozilla.components.feature.media.middleware.RecordingDevicesMiddleware
import mozilla.components.feature.pictureinpicture.PictureInPictureMiddleware
import mozilla.components.feature.pictureinpicture.PictureInPictureWindowFeature
import mozilla.components.feature.prompts.PromptMiddleware
import mozilla.components.feature.prompts.file.FileUploadsDirCleaner
import mozilla.components.feature.prompts.file.FileUploadsDirCleanerMiddleware
import mozilla.components.feature.protection.dashboard.ProtectionsDashboardMiddleware
import mozilla.components.feature.protection.dashboard.ProtectionsStorage
import mozilla.components.feature.pwa.ManifestStorage
import mozilla.components.feature.pwa.WebAppShortcutManager
import mozilla.components.feature.readerview.ReaderViewMiddleware
import mozilla.components.feature.recentlyclosed.RecentlyClosedMiddleware
import mozilla.components.feature.recentlyclosed.RecentlyClosedTabsStorage
import mozilla.components.feature.search.SearchApplicationName
import mozilla.components.feature.search.SearchDeviceType
import mozilla.components.feature.search.SearchUpdateChannel
import mozilla.components.feature.search.middleware.AdsTelemetryMiddleware
import mozilla.components.feature.search.middleware.SearchExtraParams
import mozilla.components.feature.search.middleware.SearchMiddleware
import mozilla.components.feature.search.region.RegionMiddleware
import mozilla.components.feature.search.storage.SearchEngineSelectorConfig
import mozilla.components.feature.search.telemetry.SerpTelemetryRepository
import mozilla.components.feature.search.telemetry.ads.AdsTelemetry
import mozilla.components.feature.search.telemetry.incontent.InContentTelemetry
import mozilla.components.feature.session.HistoryDelegate
import mozilla.components.feature.session.middleware.LastAccessMiddleware
import mozilla.components.feature.session.middleware.undo.UndoMiddleware
import mozilla.components.feature.sitepermissions.OnDiskSitePermissionsStorage
import mozilla.components.feature.summarize.settings.SummarizationSettings
import mozilla.components.feature.tabgroups.storage.repository.DefaultTabGroupRepository
import mozilla.components.feature.top.sites.DefaultTopSitesStorage
import mozilla.components.feature.top.sites.PinnedSiteStorage
import mozilla.components.feature.webcompat.WebCompatFeature
import mozilla.components.feature.webnotifications.WebNotificationFeature
import mozilla.components.lib.ai.controls.AIFeatureBlockStorage
import mozilla.components.lib.ai.controls.dataStore
import mozilla.components.lib.dataprotect.SecureAbove22Preferences
import mozilla.components.service.digitalassetlinks.RelationChecker
import mozilla.components.service.digitalassetlinks.local.StatementApi
import mozilla.components.service.digitalassetlinks.local.StatementRelationChecker
import mozilla.components.service.location.LocationService
import mozilla.components.service.location.MozillaLocationService
import mozilla.components.service.mars.MacTopSitesProvider
import mozilla.components.service.mars.MacTopSitesRequestConfig
import mozilla.components.service.mars.MacTopSitesUpdater
import mozilla.components.service.mars.NEW_TAB_TILE_1_PLACEMENT_KEY
import mozilla.components.service.mars.NEW_TAB_TILE_2_PLACEMENT_KEY
import mozilla.components.service.merino.manifest.MerinoManifestProvider
import mozilla.components.service.pocket.ContentRecommendationsRequestConfig
import mozilla.components.service.pocket.PocketStoriesConfig
import mozilla.components.service.pocket.PocketStoriesService
import mozilla.components.service.pocket.mars.api.MarsSpocsRequestConfig
import mozilla.components.service.pocket.mars.api.NEW_TAB_SPOCS_PLACEMENT_KEY
import mozilla.components.service.pocket.mars.api.Placement as MarsSpocsPlacement
import mozilla.components.service.sync.autofill.AutofillCreditCardsAddressesStorage
import mozilla.components.service.sync.logins.SyncableLoginsStorage
import mozilla.components.support.base.worker.Frequency
import mozilla.components.support.ktx.android.content.appVersionName
import mozilla.components.support.locale.LocaleManager
import mozilla.components.support.utils.DateTimeProvider
import mozilla.components.support.utils.DefaultDateTimeProvider
import mozilla.components.support.utils.DefaultDownloadFileUtils
import mozilla.components.support.utils.RunWhenReadyQueue
import org.mozilla.fenix.AppRequestInterceptor
import org.mozilla.fenix.BuildConfig
import org.mozilla.fenix.Config
import org.mozilla.fenix.IntentReceiverActivity
import org.mozilla.fenix.R
import org.mozilla.fenix.ReleaseChannel
import org.mozilla.fenix.browser.desktopmode.DefaultDesktopModeRepository
import org.mozilla.fenix.browser.desktopmode.DesktopModeMiddleware
import org.mozilla.fenix.components.search.ApplicationSearchMiddleware
import org.mozilla.fenix.components.search.SearchMigration
import org.mozilla.fenix.components.search.SearchWidgetMiddleware
import org.mozilla.fenix.downloads.DownloadService
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.ext.isLargeWindow
import org.mozilla.fenix.gecko.GeckoProvider
import org.mozilla.fenix.historymetadata.DefaultHistoryMetadataService
import org.mozilla.fenix.historymetadata.HistoryMetadataMiddleware
import org.mozilla.fenix.historymetadata.HistoryMetadataService
import org.mozilla.fenix.home.topsites.FenixDefaultTopSitesProvider
import org.mozilla.fenix.media.MediaSessionService
import org.mozilla.fenix.nimbus.BaselineFpp
import org.mozilla.fenix.nimbus.FingerprintingProtection
import org.mozilla.fenix.nimbus.FxNimbus
import org.mozilla.fenix.perf.StrictModeManager
import org.mozilla.fenix.pictureinpicture.PictureInPictureActivity
import org.mozilla.fenix.settings.advanced.getSelectedLocale
import org.mozilla.fenix.settings.downloads.DownloadLocationManager
import org.mozilla.fenix.share.DefaultSentFromFirefoxManager
import org.mozilla.fenix.share.DefaultSentFromStorage
import org.mozilla.fenix.share.SaveToPdfMiddleware
import org.mozilla.fenix.summarization.FenixSummarizationSettingsBinding
import org.mozilla.fenix.summarization.eligibility.DefaultSummarizationEligibilityChecker
import org.mozilla.fenix.summarization.eligibility.SummarizationEligibilityChecker
import org.mozilla.fenix.summarization.onboarding.FenixSummarizationFeatureConfiguration
import org.mozilla.fenix.summarization.onboarding.SummarizationFeatureDiscoveryConfiguration
import org.mozilla.fenix.tabgroups.FenixTabGroupsFeatureDiscoveryConfiguration
import org.mozilla.fenix.tabgroups.middleware.TabGroupMiddleware
import org.mozilla.fenix.tabstray.repository.uistate.DefaultTabManagerUiStateRepository
import org.mozilla.fenix.telemetry.TelemetryMiddleware
import org.mozilla.fenix.trackingprotection.TRACKERS_WINDOW_DAYS
import org.mozilla.fenix.translations.TranslationsEnabledSettings
import org.mozilla.fenix.utils.Settings.DeleteDownloadBehavior
import org.mozilla.fenix.utils.getUndoDelay
import org.mozilla.geckoview.GeckoRuntime

internal val ADDITIONAL_BUNDLED_SEARCH_ENGINE_IDS = listOf("reddit", "youtube")

/** Component group for all core browser functionality. */
@Suppress("LargeClass")
class Core(
    private val context: Context,
    private val crashReporter: CrashReporting,
    strictMode: StrictModeManager,
    visualCompletenessQueue: RunWhenReadyQueue,
    @Suppress("UnusedPrivateProperty") private val applicationScope: CoroutineScope,
) {
    /** The browser engine component initialized based on the build configuration (see build variants). */
    val engine: Engine by lazy {
        val defaultSettings =
            DefaultSettings(
                requestInterceptor = requestInterceptor,
                remoteDebuggingEnabled = context.components.settings.isRemoteDebuggingEnabled,
                testingModeEnabled = false,
                trackingProtectionPolicy = trackingProtectionPolicyFactory.createTrackingProtectionPolicy(),
                historyTrackingDelegate = HistoryDelegate(lazyHistoryStorage),
                preferredColorScheme = getPreferredColorScheme(),
                automaticFontSizeAdjustment = context.components.settings.shouldUseAutoSize,
                fontInflationEnabled = context.components.settings.shouldUseAutoSize,
                suspendMediaWhenInactive = false,
                pictureInPictureWindowAvailable = context.components.settings.isPictureInPictureWindowAvailable,
                forceUserScalableContent = context.components.settings.forceEnableZoom,
                loginAutofillEnabled = context.components.settings.shouldAutofillLoginsWithoutPrompt,
                creditCardSecurityCodeEnabled = context.components.settings.isCreditCardSecurityCodeEnabled,
                enterpriseRootsEnabled = context.components.settings.allowThirdPartyRootCerts,
                clearColor =
                    ContextCompat.getColor(
                        context,
                        R.color.fx_mobile_surface,
                    ),
                httpsOnlyMode = context.components.settings.getHttpsOnlyMode(),
                dohSettingsMode = context.components.settings.getDohSettingsMode(),
                dohProviderUrl = context.components.settings.dohProviderUrl,
                dohDefaultProviderUrl = context.components.settings.dohDefaultProviderUrl,
                dohExceptionsList = context.components.settings.dohExceptionsList.toList(),
                globalPrivacyControlEnabled = context.components.settings.shouldEnableGlobalPrivacyControl,
                fdlibmMathEnabled = FxNimbus.features.fingerprintingProtection.value().fdlibmMath,
                emailTrackerBlockingPrivateBrowsing = true,
                userCharacteristicPingCurrentVersion = FxNimbus.features.userCharacteristics.value().currentVersion,
                getDesktopMode = {
                    store.state.desktopMode
                },
                webContentIsolationStrategy =
                    WebContentIsolationStrategy.fromValue(FxNimbus.features.fission.value().isolationStrategy),
                fetchPriorityEnabled = true,
                parallelMarkingEnabled = FxNimbus.features.javascript.value().parallelMarkingEnabled,
                certificateTransparencyMode = FxNimbus.features.pki.value().certificateTransparencyMode,
                postQuantumKeyExchangeEnabled = FxNimbus.features.pqcrypto.value().postQuantumKeyExchangeEnabled,
                dohAutoselectEnabled = FxNimbus.features.doh.value().autoselectEnabled,
                bannedPorts = FxNimbus.features.networkingBannedPorts.value().bannedPortList,
                lnaBlockingEnabled = context.components.settings.isLnaBlockingEnabled,
                lnaFeatureEnabled = context.components.settings.isLnaFeatureEnabled,
                lnaTrackerBlockingEnabled = context.components.settings.isLnaTrackerBlockingEnabled,
                crliteChannel = FxNimbus.features.pki.value().crliteChannel,
                downloadDelegate =
                    EngineDownloadDelegate(
                        context = context,
                        downloadLocation = {
                            DownloadLocationManager(context.components.settings, context.contentResolver)
                                .defaultLocation
                        },
                    ),
                useContentBlockingDatabase = true,
                trackerHostsRetentionDays = TRACKERS_WINDOW_DAYS,
            )

        applyFingerprintingProtectionFeature(
            defaultSettings,
            FxNimbus.features.fingerprintingProtection.value(),
        )

        applyBaselineFingerprintingProtectionFeature(
            defaultSettings,
            FxNimbus.features.baselineFpp.value(),
        )

        // Apply third-party cookie blocking settings if the Nimbus feature is
        // enabled.
        if (FxNimbus.features.thirdPartyCookieBlocking.value().enabled) {
            defaultSettings.cookieBehaviorOptInPartitioning =
                FxNimbus.features.thirdPartyCookieBlocking.value().enabledNormal
            defaultSettings.cookieBehaviorOptInPartitioningPBM =
                FxNimbus.features.thirdPartyCookieBlocking.value().enabledPrivate
        }

        // Apply Safe Browsing V5 settings if the Nimbus feature is enabled.
        if (FxNimbus.features.safeBrowsingV5.value().featureEnabled) {
            defaultSettings.safeBrowsingV5Enabled = FxNimbus.features.safeBrowsingV5.value().enableV5
        }

        // Apply Safe Browsing Real-Time settings if the Nimbus feature is enabled.
        with(FxNimbus.features.safeBrowsingRealTime.value()) {
            if (featureEnabled) {
                defaultSettings.safeBrowsingGlobalCacheEnabled = globalCacheEnabled
                defaultSettings.safeBrowsingRealTimeEnabled = realTimeEnabled
                defaultSettings.safeBrowsingRealTimeSimulationEnabled = simulationEnabled
                defaultSettings.safeBrowsingRealTimeSimulationHitProbability = simulationHitProbability
                defaultSettings.safeBrowsingRealTimeSimulationCacheTTLSec = simulationCacheTtlSec
                defaultSettings.safeBrowsingRealTimeSimulationNegativeCacheEnabled = simulationNegativeCacheEnabled
                defaultSettings.safeBrowsingRealTimeSimulationNegativeCacheTTLSec = simulationNegativeCacheTtlSec
            }
        }

        GeckoEngine(
                context = context,
                defaultSettings = defaultSettings,
                runtime = geckoRuntime,
            )
            .also {
                WebCompatFeature.install(it)
            }
    }

    /**
     * Passed to [engine] to intercept requests for app links, and various features triggered by page load requests.
     *
     * NB: This does not need to be lazy as it is initialized with the engine on startup.
     */
    val requestInterceptor =
        AppRequestInterceptor(
            context = context,
            isPrivateForSession = { session ->
                store.state.findTabOrCustomTab(session)?.content?.private ?: true
            },
        )

    /** [Client] implementation to be used for code depending on `concept-fetch`` */
    val client: Client by lazy {
        GeckoViewFetchClient(
            context,
            geckoRuntime,
        )
    }

    val fileUploadsDirCleaner: FileUploadsDirCleaner by lazy {
        FileUploadsDirCleaner(scope = applicationScope) { context.cacheDir }
    }

    val geckoRuntime: GeckoRuntime by lazy {
        GeckoProvider.getOrCreateRuntime(
            context,
            lazyAutofillStorage,
            lazyPasswordsStorage,
            trackingProtectionPolicyFactory.createTrackingProtectionPolicy(),
            applicationScope,
        )
    }

    val geckoSitePermissionsStorage by lazy {
        GeckoSitePermissionsStorage(
            geckoRuntime,
            OnDiskSitePermissionsStorage(context, coroutineScope = applicationScope),
        )
    }

    val sessionStorage: SessionStorage by lazy {
        SessionStorage(context, engine, crashReporter, applicationScope)
    }

    private val locationService: LocationService by lazy {
        if (BuildConfig.MLS_TOKEN.isEmpty()) {
            LocationService.default()
        } else {
            MozillaLocationService(context, client, BuildConfig.MLS_TOKEN)
        }
    }

    /**
     * Retained so that its [mozilla.appservices.remotesettings.RemoteSettingsClient] stays reachable for the lifetime
     * of the process. application-services only holds a weak reference to each client and skips collections whose
     * client has been collected, so a short-lived repository would opt `search-telemetry-v2` out of syncing entirely.
     */
    val serpTelemetryRepository by lazy {
        SerpTelemetryRepository(
            collectionName = COLLECTION_NAME,
            remoteSettingsService = context.components.remoteSettingsService.value,
        )
    }

    /** The [BrowserStore] holds the global [BrowserState]. */
    val store by lazy {
        val searchExtraParamsNimbus = FxNimbus.features.searchExtraParams.value()
        val searchExtraParams =
            searchExtraParamsNimbus
                .takeIf { it.enabled }
                ?.run {
                    SearchExtraParams(
                        searchEngine,
                        featureEnabler.keys.firstOrNull(),
                        featureEnabler.values.firstOrNull(),
                        channelId.keys.first(),
                        channelId.values.first(),
                    )
                }

        val middlewareList =
            listOf(
                ProfileMarkerMiddleware(markerName = "BrowserStore", profiler = engine.profiler),
                LogMiddleware(tag = "BrowserStore", shouldIncludeDetailedData = { Config.channel.isDebug }),
                LastAccessMiddleware(),
                RecentlyClosedMiddleware(recentlyClosedTabsStorage, RECENTLY_CLOSED_MAX, applicationScope),
                DownloadMiddleware(
                    applicationContext = context,
                    downloadServiceClass = DownloadService::class.java,
                    deleteFileFromStorage = {
                        context.components.settings.deleteDownloadBehavior == DeleteDownloadBehavior.DELETE_FROM_DEVICE
                    },
                    downloadFileUtils =
                        DefaultDownloadFileUtils(
                            context = context.applicationContext,
                            downloadLocation = {
                                DownloadLocationManager(
                                        context.components.settings,
                                        context.contentResolver,
                                    )
                                    .defaultLocation
                            },
                        ),
                ),
                ReaderViewMiddleware(),
                TelemetryMiddleware(context, context.components.settings, metrics, crashReporter),
                ThumbnailsMiddleware(thumbnailStorage),
                UndoMiddleware(context.components.settings.getUndoDelay()),
                RegionMiddleware(context, locationService, applicationScope = applicationScope),
                SearchMiddleware(
                    context = context,
                    additionalBundledSearchEngineIds = ADDITIONAL_BUNDLED_SEARCH_ENGINE_IDS,
                    migration = SearchMigration(context),
                    searchExtraParams = searchExtraParams,
                    searchEngineSelectorConfig = getSearchEngineSelectorConfig(),
                ),
                RecordingDevicesMiddleware(context, context.components.notificationsDelegate, applicationScope),
                PromptMiddleware(applicationScope),
                AdsTelemetryMiddleware(adsTelemetry),
                LastMediaAccessMiddleware(),
                HistoryMetadataMiddleware(historyMetadataService),
                ProtectionsDashboardMiddleware(protectionsStorage),
                SessionPrioritizationMiddleware(),
                SaveToPdfMiddleware(context),
                FxSuggestFactsMiddleware(),
                FileUploadsDirCleanerMiddleware(fileUploadsDirCleaner),
                DesktopModeMiddleware(repository = DefaultDesktopModeRepository(context = context)),
                ApplicationSearchMiddleware(context),
                SearchWidgetMiddleware(context),
                // We are disabling automatically initializing translations so that we can control when
                // we start this process. For details, see:
                // https://bugzilla.mozilla.org/show_bug.cgi?id=1958042
                TranslationsMiddleware(
                    engine = engine,
                    scope = MainScope(),
                    automaticallyInitialize = false,
                    isTranslationsEnabled = {
                        TranslationsEnabledSettings.dataStore(context).isEnabled.first()
                    },
                ),
                AboutHomeMiddleware(homepageTitle = context.getString(R.string.tab_tray_homepage_tab)),
                BrowserVisualCompletenessMiddleware(visualCompletenessQueue),
                TabGroupMiddleware(tabGroupRepository = tabGroupRepository, scope = applicationScope),
                PictureInPictureMiddleware(),
            )

        BrowserStore(
                middleware =
                    middlewareList +
                        EngineMiddleware.create(
                            engine,
                            // We are disabling automatic suspending of engine sessions under memory pressure.
                            // Instead we solely rely on GeckoView and the Android system to reclaim memory
                            // when needed. For details, see:
                            // https://bugzilla.mozilla.org/show_bug.cgi?id=1752594
                            // https://github.com/mozilla-mobile/fenix/issues/12731
                            // https://github.com/mozilla-mobile/android-components/issues/11300
                            // https://github.com/mozilla-mobile/android-components/issues/11653
                            trimMemoryAutomatically = false,
                        )
            )
            .apply {
                // Install the "icons" WebExtension to automatically load icons for every visited website.
                icons.install(engine, this)

                applicationScope.launch {
                    val providerList = serpTelemetryRepository.updateProviderList()
                    // Install the "ads" WebExtension to get the links in an partner page.
                    adsTelemetry.install(engine, this@apply, providerList)
                    // Install the "cookies" WebExtension and tracks user interaction with SERPs.
                    searchTelemetry.install(engine, this@apply, providerList)
                }

                WebNotificationFeature(
                    context,
                    engine,
                    icons,
                    R.drawable.ic_status_logo,
                    permissionStorage.permissionsStorage,
                    IntentReceiverActivity::class.java,
                    notificationsDelegate = context.components.notificationsDelegate,
                )

                MediaSessionFeature(context, MediaSessionService::class.java, this).start()
                if (context.components.settings.isPictureInPictureWindowAvailable) {
                    PictureInPictureWindowFeature(context, this, PictureInPictureActivity::class.java).start()
                }
                CarUxRestrictionsFeature(
                        applicationContext = context,
                        store = this,
                    )
                    .start()
            }
    }

    /** The [CustomTabsServiceStore] holds global custom tabs related data. */
    val customTabsStore by lazy { CustomTabsServiceStore() }

    /** [FileSizeFormatter] used to format the size of the file items. */
    val fileSizeFormatter: FileSizeFormatter by lazy { DefaultFileSizeFormatter(context.applicationContext) }

    /** [DateTimeProvider] used to provide date and time information. */
    val dateTimeProvider: DateTimeProvider by lazy { DefaultDateTimeProvider() }

    /** [DateTimeProvider] used to provide date and time information. */
    val downloadEstimator: DownloadEstimator by lazy { DownloadEstimator(dateTimeProvider = dateTimeProvider) }

    /** The [RelationChecker] checks Digital Asset Links relationships for Trusted Web Activities. */
    val relationChecker: RelationChecker by lazy {
        StatementRelationChecker(StatementApi(client))
    }

    /** The [HistoryMetadataService] is used to record history metadata. */
    val historyMetadataService: HistoryMetadataService by lazy {
        DefaultHistoryMetadataService(storage = historyStorage)
    }

    /** The [ProtectionsStorage] is used to store tracker blocking statistics. */
    val protectionsStorage: ProtectionsStorage by lazy {
        ProtectionsStorage(context)
    }

    val merinoManifestProvider by lazy {
        MerinoManifestProvider(context.assets)
    }

    /** Icons component for loading, caching and processing website icons. */
    val icons by lazy {
        BrowserIcons(
            context = context,
            httpClient = client,
            manifestProvider = merinoManifestProvider,
        )
    }

    val metrics by lazy {
        context.components.analytics.metrics
    }

    val adsTelemetry by lazy {
        AdsTelemetry()
    }

    val searchTelemetry by lazy {
        InContentTelemetry()
    }

    /** Shortcut component for managing shortcuts on the device home screen. */
    val webAppShortcutManager by lazy {
        WebAppShortcutManager(
            context,
            client,
            webAppManifestStorage,
        )
    }

    /** A component for managing `sent from firefox` feature. */
    val sentFromFirefoxManager by lazy {
        with(FxNimbus.features.sentFromFirefox.value()) {
            DefaultSentFromFirefoxManager(
                snackbarEnabled = showSnackbar,
                templateMessage = templateMessage,
                appName = context.getString(R.string.firefox),
                downloadLink = downloadLink,
                storage = DefaultSentFromStorage(context.components.settings),
            )
        }
    }

    // Lazy wrappers around storage components are used to pass references to these components without
    // initializing them until they're accessed.
    // Use these for startup-path code, where we don't want to do any work that's not strictly necessary.
    // For example, this is how the GeckoEngine delegates (history, logins) are configured.
    // We can fully initialize GeckoEngine without initialized our storage.
    val lazyHistoryStorage = lazy { PlacesHistoryStorage(context, crashReporter) }
    val lazyBookmarksStorage = lazy { PlacesBookmarksStorage(context) }
    val lazyPasswordsStorage = lazy { SyncableLoginsStorage(context, lazySecurePrefs) }
    val lazyAutofillStorage = lazy { AutofillCreditCardsAddressesStorage(context, lazySecurePrefs) }
    val lazyDomainsAutocompleteProvider = lazy {
        // Assume this is used together with other autocomplete providers (like history) which have priority 0
        // and set priority 1 for the domains provider to ensure other providers' results are shown first.
        ShippedDomainsProvider(1).also { shippedDomainsProvider ->
            shippedDomainsProvider.initialize(context)
        }
    }
    val lazySessionAutocompleteProvider = lazy {
        SessionAutocompleteProvider(store)
    }

    /** The storage component to sync and persist tabs in a Firefox Sync account. */
    val lazyRemoteTabsStorage = lazy { RemoteTabsStorage(context, crashReporter) }

    val recentlyClosedTabsStorage = lazy { RecentlyClosedTabsStorage(context, engine, crashReporter) }

    // For most other application code (non-startup), these wrappers are perfectly fine and more ergonomic.
    val historyStorage: PlacesHistoryStorage
        get() = lazyHistoryStorage.value

    val bookmarksStorage: PlacesBookmarksStorage
        get() = lazyBookmarksStorage.value

    val passwordsStorage: SyncableLoginsStorage
        get() = lazyPasswordsStorage.value

    val autofillStorage: AutofillCreditCardsAddressesStorage
        get() = lazyAutofillStorage.value

    val domainsAutocompleteProvider: BaseDomainAutocompleteProvider?
        get() =
            if (FxNimbus.features.suggestShippedDomains.value().enabled) {
                lazyDomainsAutocompleteProvider.value
            } else {
                null
            }

    val sessionAutocompleteProvider: SessionAutocompleteProvider
        get() = lazySessionAutocompleteProvider.value

    val tabCollectionStorage by lazy {
        TabCollectionStorage(
            context,
            strictMode,
        )
    }

    /** A storage component for persisting thumbnail images of tabs. */
    val thumbnailStorage by lazy { ThumbnailStorage(context) }

    val pinnedSiteStorage by lazy { PinnedSiteStorage(context) }

    /** A provider for default top sites that are bundled with the applications. */
    val defaultTopSitesProvider by lazy {
        FenixDefaultTopSitesProvider(
            browserStore = store,
            resources = context.resources,
            crashReporter = context.components.analytics.crashReporter,
            blocklistHandler = context.components.blocklistHandler,
            experiments = {
                buildSet {
                    if (context.components.settings.enableRegionalDefaultShortcuts) {
                        add(FenixDefaultTopSitesProvider.REGIONAL_DEFAULT_SHORTCUTS_EXPERIMENT)
                    }
                }
            },
        )
    }

    @Suppress("MagicNumber")
    val pocketStoriesConfig by lazy {
        PocketStoriesConfig(
            client,
            contentRecommendationsParams =
                ContentRecommendationsRequestConfig(
                    locale = LocaleManager.getSelectedLocale(context),
                    userAgent = engine.settings.userAgentString.orEmpty(),
                ),
            marsSponsoredContentsParams =
                MarsSpocsRequestConfig(
                    contextId = context.components.settings.contileContextId,
                    userAgent = engine.settings.userAgentString,
                    placements =
                        listOf(
                            MarsSpocsPlacement(
                                placement = NEW_TAB_SPOCS_PLACEMENT_KEY,
                                count = 10,
                            )
                        ),
                ),
        )
    }
    val pocketStoriesService by lazy {
        PocketStoriesService(
            context = context,
            pocketStoriesConfig = pocketStoriesConfig,
            crashReporter = crashReporter,
        )
    }

    val macTopSitesProvider by lazy {
        MacTopSitesProvider(
            adsClientProvider = context.components.ads.lazyAdsClientProvider,
            requestConfig =
                MacTopSitesRequestConfig(
                    placements =
                        listOf(
                            NEW_TAB_TILE_1_PLACEMENT_KEY,
                            NEW_TAB_TILE_2_PLACEMENT_KEY,
                        )
                ),
            crashReporter = crashReporter,
        )
    }

    @Suppress("MagicNumber")
    val macTopSitesUpdater by lazy {
        MacTopSitesUpdater(
            context = context,
            provider = macTopSitesProvider,
            frequency = Frequency(3, TimeUnit.HOURS),
        )
    }

    val topSitesStorage by lazy {
        DefaultTopSitesStorage(
            pinnedSitesStorage = pinnedSiteStorage,
            historyStorage = historyStorage,
            topSitesProvider = macTopSitesProvider,
            defaultTopSitesProvider = defaultTopSitesProvider,
        )
    }

    val permissionStorage by lazy { PermissionStorage(context) }

    val webAppManifestStorage by lazy { ManifestStorage(context) }

    val loginExceptionStorage by lazy { LoginExceptionStorage(context) }

    val summarizationSettingsBinding: FenixSummarizationSettingsBinding by lazy {
        FenixSummarizationSettingsBinding(
            summarizationSettings = SummarizationSettings.dataStore(context),
            aiFeatureBlockStorage = AIFeatureBlockStorage.dataStore(context),
        )
    }

    /**
     * Fenix implementation of [SummarizationFeatureDiscoveryConfiguration] backed by [org.mozilla.fenix.utils.Settings]
     */
    val summarizeFeatureSettings: FenixSummarizationFeatureConfiguration by lazy {
        FenixSummarizationFeatureConfiguration(
            settings = context.components.settings,
            summarizationSettingsBinding = summarizationSettingsBinding,
        )
    }

    val tabManagerUiStateRepository by lazy {
        DefaultTabManagerUiStateRepository(context = context, stateFlowScope = applicationScope)
    }

    val tabGroupDiscoveryFeatureConfiguration by lazy {
        FenixTabGroupsFeatureDiscoveryConfiguration(
            settings = context.components.settings,
            tabGroupUiStateRepository = tabManagerUiStateRepository,
            scope = applicationScope,
        )
    }

    val tabGroupRepository by lazy { DefaultTabGroupRepository(context) }

    /** Summarization eligibility checker */
    val summarizationEligibilityChecker: SummarizationEligibilityChecker by lazy {
        DefaultSummarizationEligibilityChecker()
    }

    /**
     * Regular Shared Preferences. Any values previously encrypted by [SecureAbove22Preferences] are migrated on first
     * access.
     */
    private fun getAbove22Preferences() =
        SecureAbove22Preferences(
            context = context,
            name = KEY_STORAGE_NAME,
            forceInsecure = true,
            crashReporting = crashReporter,
        )

    // Temporary. See https://github.com/mozilla-mobile/fenix/issues/19155
    private val lazySecurePrefs = lazy { getAbove22Preferences() }
    val trackingProtectionPolicyFactory =
        TrackingProtectionPolicyFactory(context.components.settings, context.resources)

    /** Sets Preferred Color scheme based on Dark/Light Theme Settings or Current Configuration */
    fun getPreferredColorScheme(): PreferredColorScheme {
        val inDark =
            (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
                Configuration.UI_MODE_NIGHT_YES
        val settings = context.components.settings
        return when {
            settings.shouldUseDarkTheme || settings.shouldUseOledTheme -> PreferredColorScheme.Dark
            settings.shouldUseLightTheme -> PreferredColorScheme.Light
            inDark -> PreferredColorScheme.Dark
            else -> PreferredColorScheme.Light
        }
    }

    /** Gets a [SearchEngineSelectorConfig] for the app and device. */
    private fun getSearchEngineSelectorConfig(): SearchEngineSelectorConfig? {
        if (!context.components.settings.useRemoteSearchConfiguration) {
            return null
        }

        val updateChannel =
            when (Config.channel) {
                ReleaseChannel.Debug -> SearchUpdateChannel.DEFAULT
                ReleaseChannel.Nightly -> SearchUpdateChannel.NIGHTLY
                ReleaseChannel.Beta -> SearchUpdateChannel.BETA
                ReleaseChannel.Release -> SearchUpdateChannel.RELEASE
            }

        val deviceType =
            if (context.isLargeWindow()) {
                SearchDeviceType.TABLET
            } else {
                SearchDeviceType.SMARTPHONE
            }

        return SearchEngineSelectorConfig(
            appName = SearchApplicationName.FIREFOX_ANDROID,
            appVersion = context.appVersionName,
            deviceType = deviceType,
            experiment = "",
            updateChannel = updateChannel,
            service = context.components.remoteSettingsService.value,
            useSearchConfigV3 = context.components.settings.useSearchConfigV3,
        )
    }

    companion object {
        private const val KEY_STORAGE_NAME = "core_prefs"
        private const val RECENTLY_CLOSED_MAX = 10
        const val HISTORY_METADATA_MAX_AGE_IN_MS = 14 * 24 * 60 * 60 * 1000 // 14 days

        // Maximum number of suggestions returned from the history search engine source.
        const val METADATA_HISTORY_SUGGESTION_LIMIT = 100

        // Maximum number of suggestions returned from shortcut search engine.
        const val METADATA_SHORTCUT_SUGGESTION_LIMIT = 20

        // collection name to fetch from server for SERP telemetry
        const val COLLECTION_NAME = "search-telemetry-v2"
        internal const val REMOTE_PROD_ENDPOINT_URL = "https://firefox.settings.services.mozilla.com"
        internal const val REMOTE_STAGE_ENDPOINT_URL = "https://firefox.settings.services.allizom.org"
        internal const val REMOTE_DEV_ENDPOINT_URL = "https://remote-settings-dev.allizom.org"
    }
}

/**
 * Applies the Nimbus `fingerprinting-protection` feature to [settings].
 *
 * Each value is optional. A `null` means the recipe did not supply that value, so the existing setting is left
 * untouched rather than being reset to a manifest default. This lets a recipe change one field (for example
 * `fdlibm-math`) without silently overwriting the user's choices for the others.
 *
 * @param settings the engine settings to update in place.
 * @param feature the Nimbus feature value to apply.
 */
@VisibleForTesting
internal fun applyFingerprintingProtectionFeature(
    settings: DefaultSettings,
    feature: FingerprintingProtection,
) {
    feature.overrides?.let { settings.fingerprintingProtectionOverrides = it }
    feature.enabledNormal?.let { settings.fingerprintingProtection = it }
    feature.enabledPrivate?.let { settings.fingerprintingProtectionPrivateBrowsing = it }
}

/**
 * Applies the Nimbus `baseline-fpp` feature to [settings].
 *
 * Each value is optional. A `null` means the recipe did not supply that value, so the existing setting is left
 * untouched rather than being reset to a manifest default.
 *
 * @param settings the engine settings to update in place.
 * @param feature the Nimbus feature value to apply.
 */
@VisibleForTesting
internal fun applyBaselineFingerprintingProtectionFeature(
    settings: DefaultSettings,
    feature: BaselineFpp,
) {
    feature.enabled?.let { settings.baselineFingerprintingProtection = it }
    feature.overrides?.let { settings.baselineFingerprintingProtectionOverrides = it }
}
