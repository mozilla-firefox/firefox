/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.utils

import android.accessibilityservice.AccessibilityServiceInfo.CAPABILITY_CAN_PERFORM_GESTURES
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Context.MODE_PRIVATE
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.content.res.Resources
import android.os.Environment
import android.view.accessibility.AccessibilityManager
import androidx.annotation.VisibleForTesting
import androidx.annotation.VisibleForTesting.Companion.PRIVATE
import androidx.core.content.edit
import androidx.lifecycle.LifecycleOwner
import androidx.preference.PreferenceManager
import java.io.File
import java.security.InvalidParameterException
import java.util.concurrent.TimeUnit.MILLISECONDS
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import mozilla.components.concept.engine.Engine
import mozilla.components.concept.engine.Engine.HttpsOnlyMode
import mozilla.components.feature.automotive.isAndroidAutomotiveAvailable
import mozilla.components.feature.sitepermissions.SitePermissionsRules
import mozilla.components.feature.sitepermissions.SitePermissionsRules.Action
import mozilla.components.feature.sitepermissions.SitePermissionsRules.AutoplayAction
import mozilla.components.lib.crash.store.CrashReportOption
import mozilla.components.support.base.log.logger.Logger
import mozilla.components.support.ktx.android.content.PreferencesHolder
import mozilla.components.support.ktx.android.content.booleanPreference
import mozilla.components.support.ktx.android.content.doesDeviceHaveHinge
import mozilla.components.support.ktx.android.content.floatPreference
import mozilla.components.support.ktx.android.content.intPreference
import mozilla.components.support.ktx.android.content.longPreference
import mozilla.components.support.ktx.android.content.pixelSizeFor
import mozilla.components.support.ktx.android.content.stringPreference
import mozilla.components.support.ktx.android.content.stringSetPreference
import mozilla.components.support.locale.LocaleManager
import mozilla.components.support.utils.Browsers
import mozilla.components.support.utils.ext.PackageManagerCompatHelper
import mozilla.components.support.utils.ext.packageManagerCompatHelper
import org.mozilla.experiments.nimbus.NimbusEventStore
import org.mozilla.fenix.BuildConfig
import org.mozilla.fenix.Config
import org.mozilla.fenix.FeatureFlags
import org.mozilla.fenix.GleanMetrics.TopSites
import org.mozilla.fenix.R
import org.mozilla.fenix.autofill.address.RegionAddressFeatureGate
import org.mozilla.fenix.browser.browsingmode.BrowsingMode
import org.mozilla.fenix.components.lens.CameraMode
import org.mozilla.fenix.components.settings.counterPreference
import org.mozilla.fenix.components.settings.featureFlagBooleanPreference
import org.mozilla.fenix.components.settings.lazyFeatureFlagBooleanPreference
import org.mozilla.fenix.components.toolbar.ToolbarPosition
import org.mozilla.fenix.crashes.crashReportOption
import org.mozilla.fenix.debugsettings.addresses.EmptyAddressesDebugRegionRepository
import org.mozilla.fenix.debugsettings.addresses.SharedPrefsAddressesDebugRegionRepository
import org.mozilla.fenix.ext.TALL_SCREEN_HEIGHT_DP
import org.mozilla.fenix.ext.WIDE_SCREEN_WIDTH_DP
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.ext.getPreferenceKey
import org.mozilla.fenix.home.pocket.ContentRecommendationsFeatureHelper
import org.mozilla.fenix.home.topsites.FenixDefaultTopSitesProvider
import org.mozilla.fenix.home.topsites.TopSitesConfigConstants.TOP_SITES_MAX_COUNT
import org.mozilla.fenix.nimbus.DefaultBrowserPrompt
import org.mozilla.fenix.nimbus.FxNimbus
import org.mozilla.fenix.nimbus.HomeScreenSection
import org.mozilla.fenix.nimbus.OpeningScreenOption
import org.mozilla.fenix.nimbus.TrackersBlockedAnimationMode
import org.mozilla.fenix.settings.PhoneFeature
import org.mozilla.fenix.settings.ShortcutType
import org.mozilla.fenix.settings.deletebrowsingdata.DeleteBrowsingDataOnQuitType
import org.mozilla.fenix.settings.registerOnSharedPreferenceChangeListener
import org.mozilla.fenix.settings.sitepermissions.AUTOPLAY_BLOCK_ALL
import org.mozilla.fenix.settings.sitepermissions.AUTOPLAY_BLOCK_AUDIBLE
import org.mozilla.fenix.tabstray.DefaultTabManagementFeatureHelper
import org.mozilla.fenix.termsofuse.TOU_VERSION
import org.mozilla.fenix.wallpapers.Wallpaper

private const val AUTOPLAY_USER_SETTING = "AUTOPLAY_USER_SETTING"

/**
 * A simple wrapper for SharedPreferences that makes reading preference a little bit easier.
 *
 * @param appContext Reference to application context.
 * @param packageName Package name of the application.
 * @param packageManagerCompatHelper Helper for accessing [android.content.pm.PackageManager] methods.
 * @param isBenchmarkBuild Boolean that will be true only when the app is built for Baseline Profile or Macrobenchmark.
 * @param currentTimeMillis provider for the current time in milliseconds, injectable for testing.
 * @param isCrashReportEnabledInBuild Whether the build itself permits crash reporting at all. Injected for testing.
 */
@Suppress("LargeClass", "TooManyFunctions")
class Settings(
    private val appContext: Context,
    private val packageName: String = appContext.packageName,
    private val packageManagerCompatHelper: PackageManagerCompatHelper = appContext.packageManagerCompatHelper,
    private val isBenchmarkBuild: Boolean = BuildConfig.IS_BENCHMARK_BUILD,
    private val currentTimeMillis: () -> Long = { System.currentTimeMillis() },
    private val isCrashReportEnabledInBuild: Boolean = BuildConfig.CRASH_REPORTING && Config.channel.isReleased,
) : PreferencesHolder {
    companion object {
        const val FENIX_PREFERENCES = "fenix_preferences"

        private const val BLOCKED_INT = 0
        private const val ASK_TO_ALLOW_INT = 1
        private const val ALLOWED_INT = 2
        private const val INACTIVE_TAB_MINIMUM_TO_SHOW_AUTO_CLOSE_DIALOG = 20

        const val THIRTY_SECONDS_MS = 30 * 1000L
        const val FOUR_HOURS_MS = 60 * 60 * 4 * 1000L
        const val ONE_MINUTE_MS = 60 * 1000L
        const val ONE_HOUR_MS = 60 * ONE_MINUTE_MS
        const val ONE_DAY_MS = 60 * 60 * 24 * 1000L
        const val THREE_DAYS_MS = 3 * ONE_DAY_MS
        const val FIVE_DAYS_MS = 5 * ONE_DAY_MS
        const val ONE_WEEK_MS = 60 * 60 * 24 * 7 * 1000L
        const val ONE_MONTH_MS = (60 * 60 * 24 * 365 * 1000L) / 12

        /**
         * The minimum number a search groups should contain.
         *
         * Mutable so that tests can lower the threshold.
         */
        internal var searchGroupMinimumSites: Int = 2

        private fun Action.toInt() =
            when (this) {
                Action.BLOCKED -> BLOCKED_INT
                Action.ASK_TO_ALLOW -> ASK_TO_ALLOW_INT
                Action.ALLOWED -> ALLOWED_INT
            }

        private fun AutoplayAction.toInt() =
            when (this) {
                AutoplayAction.BLOCKED -> BLOCKED_INT
                AutoplayAction.ALLOWED -> ALLOWED_INT
            }

        private fun Int.toAction() =
            when (this) {
                BLOCKED_INT -> Action.BLOCKED
                ASK_TO_ALLOW_INT -> Action.ASK_TO_ALLOW
                ALLOWED_INT -> Action.ALLOWED
                else -> throw InvalidParameterException("$this is not a valid SitePermissionsRules.Action")
            }

        private fun Int.toAutoplayAction() =
            when (this) {
                BLOCKED_INT -> AutoplayAction.BLOCKED
                ALLOWED_INT -> AutoplayAction.ALLOWED
                // Users from older versions may have saved invalid values. Migrate them to BLOCKED
                ASK_TO_ALLOW_INT -> AutoplayAction.BLOCKED
                else -> throw InvalidParameterException("$this is not a valid SitePermissionsRules.AutoplayAction")
            }

        /** DoH setting is set to "Default", corresponds to TRR_MODE_OFF (0) from GeckoView */
        private const val DOH_SETTINGS_DEFAULT = 0

        /** DoH setting is set to "Increased", corresponds to TRR_MODE_FIRST (2) from GeckoView */
        private const val DOH_SETTINGS_INCREASED = 2

        /** DoH setting is set to "Max", corresponds to TRR_MODE_ONLY (3) from GeckoView */
        private const val DOH_SETTINGS_MAX = 3

        /** DoH is disabled, corresponds to TRR_MODE_DISABLED (5) from GeckoView */
        private const val DOH_SETTINGS_OFF = 5

        /** Bug 1946867 - Currently "hardcoded" to the DoH TRR URI of Cloudflare */
        private const val CLOUDFLARE_URI = "https://mozilla.cloudflare-dns.com/dns-query"
    }

    private val logger = Logger("Settings")

    val isCrashReportingEnabled: Boolean
        get() = isCrashReportEnabledInBuild && crashReportOption() != CrashReportOption.Never

    override val preferences: SharedPreferences = appContext.getSharedPreferences(FENIX_PREFERENCES, MODE_PRIVATE)

    /** Indicates if the recent saved bookmarks functionality should be visible. */
    var showBookmarksHomeFeature by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_customization_bookmarks),
            default = { false },
        )

    /** Indicates if the recent tabs functionality should be visible. */
    var showRecentTabsFeature by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_recent_tabs),
            default = { homescreenSections[HomeScreenSection.JUMP_BACK_IN] == true },
        )

    /** Indicates if the stories homescreen section should be shown. */
    @Suppress("DEPRECATION")
    var showPocketRecommendationsFeature by
        lazyFeatureFlagBooleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_pocket_homescreen_recommendations),
            featureFlag = ContentRecommendationsFeatureHelper.isContentRecommendationsFeatureEnabled(appContext),
            defaultValue = { homescreenSections[HomeScreenSection.POCKET] == true },
        )

    /** Indicates what simple toolbar shortcut key is currently selected. */
    var toolbarSimpleShortcutKey: String by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_toolbar_simple_shortcut),
            default = { ShortcutType.NEW_TAB.value },
            persistDefaultIfNotExists = true,
        )

    /** Indicates what expanded toolbar shortcut key is currently selected. */
    var toolbarExpandedShortcutKey: String by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_toolbar_expanded_shortcut),
            default = { ShortcutType.BOOKMARK.value },
            persistDefaultIfNotExists = true,
        )

    /**
     * Indicates what shortcut key is currently selected for the simple toolbar while the tab strip is enabled. The tab
     * strip provides its own "new tab" button, so this uses a separate option set that excludes it.
     */
    var toolbarTabStripShortcutKey: String by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_toolbar_tab_strip_shortcut),
            default = { ShortcutType.SHARE.value },
            persistDefaultIfNotExists = true,
        )

    /**
     * The shortcut key that the simple toolbar's primary slot should currently use: the tab-strip specific key when the
     * tab strip is enabled, otherwise the regular simple toolbar key.
     */
    val activeSimpleToolbarShortcutKey: String
        get() = if (isTabStripEnabled) toolbarTabStripShortcutKey else toolbarSimpleShortcutKey

    /** Indicates if the Pocket recommendations homescreen section should also show sponsored stories. */
    @Suppress("DEPRECATION")
    val showPocketSponsoredStories by
        lazyFeatureFlagBooleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_pocket_sponsored_stories),
            defaultValue = { homescreenSections[HomeScreenSection.POCKET_SPONSORED_STORIES] == true },
            featureFlag = ContentRecommendationsFeatureHelper.isPocketSponsoredStoriesFeatureEnabled(appContext),
        )

    /** Indicates whether or not the "Recently Visited" section should be shown on the home screen. */
    var historyMetadataUIFeature by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_history_metadata_feature),
            default = { false },
        )

    /** Indicates whether or not the "Synced Tabs" section should be shown on the home screen. */
    val showSyncedTabs: Boolean
        get() = FxNimbus.features.homescreen.value().sectionsEnabled[HomeScreenSection.SYNCED_TABS] == true

    /** Indicates whether or not the "Collections" section should be shown on the home screen. */
    val collections: Boolean
        get() =
            !hideCollectionsUi &&
                FxNimbus.features.homescreen.value().sectionsEnabled[HomeScreenSection.COLLECTIONS] == true

    /** Whether the Collections UI should be hidden. */
    var hideCollectionsUi by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_hide_collections),
            default = { FxNimbus.features.collectionsToTabGroupsMigration.value().hideCollectionsUi },
        )

    /** Whether the Collections to Tab Groups migration should run. */
    var migrateCollectionsToTabGroupsEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_migrate_collections_to_tab_groups),
            default = { FxNimbus.features.collectionsToTabGroupsMigration.value().enabled },
        )

    /** Whether the Collections to Tab Groups has been migrated. */
    var hasMigratedCollectionsToTabGroups by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_has_migrated_collections_to_tab_groups),
            default = false,
        )

    /** The set of Collections IDs migrated to Tab Groups. */
    var migratedCollectionIds by
        stringSetPreference(
            appContext.getPreferenceKey(R.string.pref_key_migrated_collection_ids),
            default = setOf(),
        )

    /** Indicates whether the collections migration card should be shown. */
    var shouldShowCollectionsMigrationCard by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_show_collections_migration_card),
            default = false,
        )

    /** Indicates whether or not top sites should be shown on the home screen. */
    var showTopSitesFeature by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_show_top_sites),
            default = { homescreenSections[HomeScreenSection.TOP_SITES] == true },
        )

    /** Indicates whether the user last left the homepage shortcuts expanded. */
    var topSitesExpanded by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_top_sites_expanded),
            default = false,
        )

    /** Indicates whether the homepage shortcuts should start expanded. */
    val shouldExpandTopSites: Boolean
        get() = FxNimbus.features.homepageShortcutsRememberExpanded.value().enabled && topSitesExpanded

    /** Indicates whether or not the top frecent sites are shown along with the pinned top sites. */
    var showTopFrecentSites by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_show_top_frecent_sites),
            default = true,
        )

    /** Indicates whether or not the privacy report should be shown on the home screen. */
    var showPrivacyReportFeature by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_privacy_report),
            default = { homescreenSections[HomeScreenSection.PRIVACY_REPORT] == true },
        )

    /** [showPrivacyReportFeature], emitting its current value and then every change. */
    val showPrivacyReportFeatureFlow: Flow<Boolean> = callbackFlow {
        val key = appContext.getPreferenceKey(R.string.pref_key_privacy_report)
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, changedKey ->
            if (changedKey == null || changedKey == key) {
                trySend(showPrivacyReportFeature)
            }
        }
        preferences.registerOnSharedPreferenceChangeListener(listener)
        send(showPrivacyReportFeature)
        awaitClose { preferences.unregisterOnSharedPreferenceChangeListener(listener) }
    }
        .distinctUntilChanged()

    /** Indicates whether or not the privacy report should be shown in the tab manager. */
    var showPrivacyReportInTabManager by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_privacy_report_tab_manager),
            default = true,
        )

    /** [showPrivacyReportInTabManager], emitting its current value and then every change. */
    val showPrivacyReportInTabManagerFlow: Flow<Boolean> = callbackFlow {
        val key = appContext.getPreferenceKey(R.string.pref_key_privacy_report_tab_manager)
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, changedKey ->
            if (changedKey == null || changedKey == key) {
                trySend(showPrivacyReportInTabManager)
            }
        }
        preferences.registerOnSharedPreferenceChangeListener(listener)
        send(showPrivacyReportInTabManager)
        awaitClose { preferences.unregisterOnSharedPreferenceChangeListener(listener) }
    }
        .distinctUntilChanged()

    private val homescreenSections: Map<HomeScreenSection, Boolean>
        get() = FxNimbus.features.homescreen.value().sectionsEnabled

    var numberOfAppLaunches by
        intPreference(
            appContext.getPreferenceKey(R.string.pref_key_times_app_opened),
            default = 0,
        )

    /**
     * In bug 1979885 we switched from manually tracking displaying review prompt to recording it as an event in Nimbus
     * which let's us check if later with a JEXL expression.
     *
     * If a previously tracked value exists then this migrates it to an event.
     */
    fun migrateLastReviewPromptTimePrefIfNeeded(nimbusEventStore: NimbusEventStore) {
        val oldKey = "pref_key_last_review_prompt_shown_time"

        if (!preferences.contains(oldKey)) return

        val lastReviewPromptTimeInMillis =
            try {
                preferences.getLong(oldKey, 0L)
            } catch (e: ClassCastException) {
                logger.warn("Unexpected pref type when trying to migrate last review prompt time", e)
                0
            }

        preferences.edit { remove(oldKey) }

        if (lastReviewPromptTimeInMillis != 0L) {
            val millisAgo = timeNowInMillis() - lastReviewPromptTimeInMillis
            nimbusEventStore.recordPastEvent(
                eventId = "review_prompt_shown",
                timeAgo = millisAgo,
                timeUnit = MILLISECONDS,
            )
        }
    }

    /** Indicates if the custom review prompt UI should be enabled. */
    var customReviewPromptUiEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_custom_review_prompt_ui_enabled),
            default = { FxNimbus.features.customReviewPromptUi.value().enabled },
        )

    var lastCfrShownTimeInMillis by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_last_cfr_shown_time),
            default = 0L,
        )

    val canShowCfr: Boolean
        get() = (currentTimeMillis() - lastCfrShownTimeInMillis) > THREE_DAYS_MS

    val cfrPopupsEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_cfr_popups_enabled),
            default = { FxNimbus.features.enablePopups.value().cfrPopupsEnabled },
        )

    val inAppMessagesEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_in_app_messages_enabled),
            default = { FxNimbus.features.enablePopups.value().inAppMessagesEnabled },
        )

    var forceEnableZoom by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_accessibility_force_enable_zoom),
            default = false,
        )

    var adjustCampaignId by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_adjust_campaign),
            default = "",
        )

    var adjustNetwork by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_adjust_network),
            default = "",
        )

    var adjustAdGroup by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_adjust_adgroup),
            default = "",
        )

    var adjustCreative by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_adjust_creative),
            default = "",
        )

    /**
     * The Glean debug view tag that may be persisted across app restarts. Empty when no tag is persisted. Only captured
     * from a tag set through Glean's debug intent using `persistDebugViewTag` at startup.
     */
    var gleanDebugViewTag by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_glean_debug_view_tag),
            default = "",
        )

    var nimbusExperimentsFetched by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_nimbus_experiments_fetched),
            default = false,
        )

    var utmParamsKnown by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_utm_params_known),
            default = false,
        )

    var utmSource by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_utm_source),
            default = "",
        )

    var utmMedium by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_utm_medium),
            default = "",
        )

    var utmCampaign by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_utm_campaign),
            default = "",
        )

    var utmTerm by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_utm_term),
            default = "",
        )

    var utmContent by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_utm_content),
            default = "",
        )

    var isUserMetaAttributed by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_is_user_meta_attributed),
            default = false,
        )

    var isUserTikTokAttributed by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_is_user_tiktok_attributed),
            default = false,
        )

    var isUserRedditAttributed by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_is_user_reddit_attributed),
            default = false,
        )

    var isUserXTwitterAttributed by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_is_user_x_twitter_attributed),
            default = false,
        )

    var isUserMolocoAttributed by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_is_user_moloco_attributed),
            default = false,
        )

    var isUserRakutenAttributed by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_is_user_rakuten_attributed),
            default = false,
        )

    var isUserSkyflagAttributed by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_is_user_skyflag_attributed),
            default = false,
        )

    var isUserQuoraAttributed by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_is_user_quora_attributed),
            default = false,
        )

    var isUserPairingCampaignAttributed by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_is_user_pairing_campaign_attributed),
            default = false,
        )

    /**
     * The [mozilla.components.concept.sync.FxAEntryPoint.entryName] of the latest authentication flow started by the
     * app, or `null` if there is none. It is kept until a flow completes.
     */
    var lastAuthFlowEntrypoint: String?
        get() = preferences.getString(lastAuthFlowEntrypointKey, null)
        set(value) = preferences.edit { putString(lastAuthFlowEntrypointKey, value) }

    private val lastAuthFlowEntrypointKey = appContext.getPreferenceKey(R.string.pref_key_last_auth_flow_entrypoint)

    /**
     * Whether the `referrals` ping has already been submitted for this profile. A referral code must only ever be
     * reported once.
     */
    var referralPingSubmitted by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_referral_ping_submitted),
            default = false,
        )

    /** The referral code carried by the install referrer, recorded for display in the debug drawer only. */
    var referralCode by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_referral_code),
            default = "",
        )

    var rtamoAddonDownloadUrl by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_rtamo_addon_download_url),
            default = "",
        )

    var rtamoAddonImageUrl by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_rtamo_addon_image_url),
            default = "",
        )

    var rtamoAddonName by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_rtamo_addon_name),
            default = "",
        )

    var contileContextId by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_contile_context_id),
            default = { TopSites.contextId.generateAndSet().toString() },
            persistDefaultIfNotExists = true,
        )

    private var storedWallpaperName by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_current_wallpaper),
            default = Wallpaper.Gradient.name,
        )

    /** The name of the selected wallpaper. A name stored before the wallpapers were renamed is migrated on read. */
    var currentWallpaperName: String
        get() {
            val storedName = storedWallpaperName
            val name = Wallpaper.migrateLegacyName(storedName)
            if (name != storedName) {
                storedWallpaperName = name
            }
            return name
        }
        set(value) {
            storedWallpaperName = value
        }

    /**
     * A cache of the text color to use on text overlaying the current wallpaper. The value will be `0` if the color is
     * unavailable.
     */
    var currentWallpaperTextColor by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_current_wallpaper_text_color),
            default = 0,
        )

    /**
     * A cache of the background color to use on cards overlaying the current wallpaper when the user's theme is set to
     * Light.
     */
    var currentWallpaperCardColorLight by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_current_wallpaper_card_color_light),
            default = 0,
        )

    /**
     * A cache of the background color to use on cards overlaying the current wallpaper when the user's theme is set to
     * Dark.
     */
    var currentWallpaperCardColorDark by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_current_wallpaper_card_color_dark),
            default = 0,
        )

    /** Indicates if the wallpaper onboarding dialog should be shown. */
    var showWallpaperOnboarding by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_wallpapers_onboarding),
            default = true,
        )

    var openLinksInAPrivateTab by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_open_links_in_a_private_tab),
            default = false,
        )

    val shouldSecureModeBeOverridden
        get() =
            allowScreenshotsInPrivateMode ||
                allowScreenCaptureInSecureScreens ||
                // Allow FTL videos from macrobenchmark tests to capture what is happening in the CUJ
                isBenchmarkBuild

    var allowScreenshotsInPrivateMode by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_allow_screenshots_in_private_mode),
            default = false,
        )

    var allowScreenCaptureInSecureScreens by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_dev_debug_allow_capture_of_secure_screens),
            default = false,
        )

    var privateBrowsingLockedFeatureEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_private_browsing_locked_enabled),
            default = { FxNimbus.features.privateBrowsingLock.value().enabled },
        )

    var privateBrowsingModeLocked by
        booleanPreference(
            appContext.getString(R.string.pref_key_private_browsing_locked),
            false,
        )

    var shouldReturnToBrowser by
        booleanPreference(
            appContext.getString(R.string.pref_key_return_to_browser),
            false,
        )

    var shouldShowMenuBanner by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_show_menu_banner),
            default = true,
        )

    /**
     * Whether the promotional banner for the menu customization feature can still be shown. Turned off when the user
     * dismisses the banner or customizes the menu.
     */
    var shouldShowCustomizeMenuBanner by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_show_customize_menu_banner),
            default = true,
        )

    /** How many times the menu was shown with the menu customization promotional banner. */
    var customizeMenuBannerViewCount by
        intPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_customize_menu_banner_view_count),
            default = 0,
        )

    var defaultSearchEngineName by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_search_engine),
            default = "",
        )

    var openInAppOpened by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_open_in_app_opened),
            default = false,
        )

    var installPwaOpened by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_install_pwa_opened),
            default = false,
        )

    var crashReportChoice by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_crash_reporting_choice),
            default = CrashReportOption.Ask.toString(),
        )

    val isRemoteDebuggingEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_remote_debugging),
            default = false,
        )

    var isTelemetryEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_telemetry),
            default = true,
        )

    var isMarketingTelemetryEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_marketing_telemetry),
            default = false,
        )

    var hasMadeMarketingTelemetrySelection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_marketing_telemetry_selection_made),
            default = false,
        )

    var hasAcceptedTermsOfService by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_terms_accepted),
            default = false,
            persistDefaultIfNotExists = true,
        )

    /** The date the user accepted the Terms of Use. */
    var termsOfUseAcceptedTimeInMillis by
        longPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_terms_accepted_date),
            default = {
                if (hasAcceptedTermsOfService) {
                    getApplicationInstalledTime(
                        packageManagerCompatHelper = packageManagerCompatHelper,
                        packageName = packageName,
                        logger = logger,
                    ) ?: 0L
                } else {
                    0L
                }
            },
        )

    var isTermsOfUsePublishedDebugDateEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_terms_latest_date),
            default = false,
            persistDefaultIfNotExists = true,
        )

    var privacyNoticeBannerLastDisplayedTimeInMillis by
        longPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_privacy_notice_banner_last_displayed_time),
            default = 0,
        )

    /** The version of the Terms of Use that the user has accepted. */
    var termsOfUseAcceptedVersion by
        intPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_terms_accepted_version),
            default = { if (hasAcceptedTermsOfService) TOU_VERSION else 0 },
        )

    /** Returns true if the terms of use feature flag is enabled */
    var isTermsOfUsePromptEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_terms_prompt_enabled),
            default = { FxNimbus.features.termsOfUsePrompt.value().enabled },
        )

    /** Returns true if the nimbus flag for showing the terms of use drag handle is true. */
    var shouldShowTermsOfUsePromptDragHandle by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_terms_prompt_drag_handle_enabled),
            default = { FxNimbus.features.termsOfUsePrompt.value().enableDragToDismiss },
        )

    /** The ID of the content option for the Terms of Use prompt. */
    var termsOfUsePromptContentOptionId by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_terms_prompt_content_option),
            default = { FxNimbus.features.termsOfUsePrompt.value().contentOption.name },
        )

    /**
     * The maximum number of times the Terms of Use prompt should be displayed.
     *
     * Use a function to ensure the most up-to-date Nimbus value is retrieved.
     */
    fun getTermsOfUseMaxDisplayCount() = FxNimbus.features.termsOfUsePrompt.value().maxDisplayCount

    /** The total number of times the Terms of Use prompt has been displayed. */
    var termsOfUsePromptDisplayedCount by
        intPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_terms_prompt_displayed_count),
            default = 0,
        )

    /**
     * Timestamp in milliseconds when the terms of use prompt was last shown to the user. A value of 0L indicates that
     * the prompt has never been shown.
     */
    var lastTermsOfUsePromptTimeInMillis: Long by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_terms_last_prompt_time),
            default = 0L,
        )

    /**
     * Users who have not accepted ToS will see a popup asking them to accept. They can select "Not now" to postpone
     * accepting.
     */
    var hasPostponedAcceptingTermsOfUse by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_terms_postponed),
            default = false,
        )

    var isDebugTermsOfServiceTriggerTimeEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_debug_terms_trigger_time),
            default = false,
            persistDefaultIfNotExists = true,
        )

    /**
     * The daily usage ping is not normally tied to normal telemetry. We set the default value to [isTelemetryEnabled]
     * because this setting was added in early 2025 and we want to make sure that users who upgrade and had telemetry
     * disabled don't start sending the daily usage ping telemetry.
     */
    var isDailyUsagePingEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_daily_usage_ping),
            default = isTelemetryEnabled,
            persistDefaultIfNotExists = true,
        )

    var isExperimentationEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_experimentation_v2),
            default = isTelemetryEnabled,
        )

    /**
     * This lets us know if the user has disabled experimentation manually so that we know if we should re-enable
     * experimentation if the user disables and re-enables telemetry.
     */
    var hasUserDisabledExperimentation by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_user_disabled_experimentation),
            default = false,
        )

    /**
     * Controls whether the user is opted into rollouts (remote improvements). Rollouts are completely decoupled from
     * telemetry and experiments, so users can receive feature updates regardless of their telemetry or experiment
     * settings.
     */
    var isRolloutsEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_rollouts),
            default = { appContext.components.nimbus.sdk.rolloutParticipation },
        )

    /**
     * Timestamp in milliseconds when the "Set as default browser" system prompt was requested. Used to calculate the
     * response time and detect if the prompt was automatically suppressed by the system (e.g., when "Don't ask again"
     * is active).
     */
    var setToDefaultPromptRequested by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_last_set_as_default_prompt_request_time),
            default = 0L,
        )

    var isOverrideTPPopupsForPerformanceTest = false

    // We do not use `booleanPreference` because we only want the "read" part of this setting to be
    // controlled by a shared pref (if any). In the secret settings, there is a toggle switch to enable
    // and disable this pref. Other than that, the `SecretDebugMenuTrigger` should be able to change
    // this setting for the duration of the session only, i.e. `SecretDebugMenuTrigger` should never
    // be able to (indirectly) change the value of the shared pref.
    var showSecretDebugMenuThisSession: Boolean = false
        get() = field || isDebugMenuPersistentlyRevealed

    /** Preference for determining whether the debug menu setting is revealed persistently */
    val isDebugMenuPersistentlyRevealed: Boolean by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_persistent_debug_menu),
            Config.channel.isDebug,
        )

    val shouldShowSecurityPinWarningSync: Boolean
        get() = loginsSecureWarningSyncCount.underMaxCount()

    val shouldShowSecurityPinWarning: Boolean
        get() = secureWarningCount.underMaxCount()

    var shouldUseLightTheme by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_light_theme),
            default = false,
        )

    var shouldUseAutoSize by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_accessibility_auto_size),
            default = true,
        )

    var fontSizeFactor by
        floatPreference(
            appContext.getPreferenceKey(R.string.pref_key_accessibility_font_scale),
            default = 1f,
        )

    val shouldShowHistorySuggestions by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_search_browsing_history),
            default = true,
        )

    val shouldShowBookmarkSuggestions by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_search_bookmarks),
            default = true,
        )

    val shouldShowSyncedTabsSuggestions by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_search_synced_tabs),
            default = true,
        )

    val shouldShowClipboardSuggestions by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_show_clipboard_suggestions),
            default = true,
        )

    var gridTabView by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tab_view_grid),
            default = true,
        )

    var manuallyCloseTabs by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_close_tabs_manually),
            default = true,
        )

    var closeTabsAfterOneDay by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_close_tabs_after_one_day),
            default = false,
        )

    var closeTabsAfterOneWeek by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_close_tabs_after_one_week),
            default = false,
        )

    var closeTabsAfterOneMonth by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_close_tabs_after_one_month),
            default = false,
        )

    var allowThirdPartyRootCerts by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_allow_third_party_root_certs),
            default = false,
        )

    var nimbusUsePreview by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_nimbus_use_preview),
            default = false,
        )

    var isFirstNimbusRun: Boolean by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_is_first_run),
            default = true,
        )

    var isFirstSplashScreenShown: Boolean by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_is_first_splash_screen_shown),
            default = false,
        )

    var nimbusLastFetchTime: Long by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_nimbus_last_fetch),
            default = 0L,
        )

    /**
     * Indicates the last time when the user was interacting with the [BrowserFragment], This is useful to determine if
     * the user has to start on the [HomeFragment] or it should go directly to the [BrowserFragment].
     *
     * This value defaults to 0L because we want to know if the user never had any interaction with the
     * [BrowserFragment]
     */
    var lastBrowseActivity by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_last_browse_activity_time),
            default = 0L,
        )

    /** Records the current time as the last time the user interacted with the [BrowserFragment]. */
    fun recordLastBrowseActivity() {
        lastBrowseActivity = currentTimeMillis()
    }

    /**
     * Indicates the last time when the user was interacting with the [HomeFragment], This is useful to determine if the
     * user has to start on the [HomeFragment] or it should go directly to the [BrowserFragment].
     *
     * This value defaults to 0L because we want to know if the user never had any interaction with the [HomeFragment]
     */
    var lastHomeActivity by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_last_home_activity_time),
            default = 0L,
        )

    /** Records the current time as the last time the user interacted with the [HomeFragment]. */
    fun recordLastHomeActivity() {
        lastHomeActivity = currentTimeMillis()
    }

    private val openingScreenDefault: OpeningScreenOption
        get() = FxNimbus.features.homepageOpeningScreenDefault.value().defaultOption

    /** Indicates if the user has selected the option to start on the home screen after four hours of inactivity. */
    var openHomepageAfterFourHoursOfInactivity by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_start_on_home_after_four_hours),
            default = { openingScreenDefault == OpeningScreenOption.HOMEPAGE_FOUR_HOURS },
        )

    /** Indicates if the user has selected the option to always start on the home screen. */
    var alwaysOpenTheHomepageWhenOpeningTheApp by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_start_on_home_always),
            default = { openingScreenDefault == OpeningScreenOption.HOMEPAGE },
        )

    /**
     * Indicates if the user has selected the option to never start on the home screen and have their last tab opened.
     */
    var alwaysOpenTheLastTabWhenOpeningTheApp by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_start_on_home_never),
            default = { openingScreenDefault == OpeningScreenOption.LAST_TAB },
        )

    /** Indicates if the request blocking feature for Local Network / Local Device Access blocking is enabled. */
    var isLnaBlockingEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_lna_blocking_enabled),
            default = { FxNimbus.features.lnaBlocking.value().blocking || Config.channel.isNightlyOrDebug },
        )

    /** Indicates if the Local Network / Local Device Access tracker blocking feature is enabled. */
    var isLnaTrackerBlockingEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_lna_tracker_blocking_enabled),
            default = { FxNimbus.features.lnaBlocking.value().blockTrackers },
        )

    /**
     * Indicates if the overall Local Network / Local Device Access feature is enabled.
     *
     * Local Network / Local Device Access blocking refers to whether or not we are blocking or allowing requests that
     * originate from remote origins targeting either localhost addresses or local network addresses.
     */
    var isLnaFeatureEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_lna_feature_enabled),
            default = { FxNimbus.features.lnaBlocking.value().enabled || Config.channel.isNightlyOrDebug },
        )

    /** Indicates whether isolated content processes are enabled or not. */
    var isIsolatedProcessEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_isolated_process),
            default = { FxNimbus.features.isolatedContentProcesses.value().enabled },
        )

    /** Indicates whether app Zygote preloading using isolated content processes are enabled or not. */
    var isAppZygoteEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_app_zygote_process),
            default = { FxNimbus.features.isolatedContentProcesses.value().appZygotePreloading },
        )

    /** Indicates if the user should start on the home screen, based on the user's preferences. */
    fun shouldStartOnHome(): Boolean {
        return when {
            openHomepageAfterFourHoursOfInactivity -> {
                timeNowInMillis() - lastBrowseActivity >= FOUR_HOURS_MS
            }
            alwaysOpenTheHomepageWhenOpeningTheApp -> {
                true
            }
            alwaysOpenTheLastTabWhenOpeningTheApp -> {
                !enableHomepageAsNewTab && lastHomeActivity > lastBrowseActivity
            }
            else -> {
                false
            }
        }
    }

    /** Indicates if the user has completed successfully first translation. */
    var showFirstTimeTranslation: Boolean by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_show_first_time_translation),
            default = true,
        )

    /** Indicates if the user wants translations to automatically be offered as a popup of the dialog. */
    var offerTranslation: Boolean by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_translations_offer),
            default = true,
        )

    /** Indicates if the user denies to ever see again the Remote Settings crash pull UI. */
    var crashPullNeverShowAgain: Boolean by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_crash_pull_never_show_again),
            default = false,
        )

    @VisibleForTesting internal fun timeNowInMillis(): Long = currentTimeMillis()

    fun getTabTimeout(): Long =
        when {
            closeTabsAfterOneDay -> ONE_DAY_MS
            closeTabsAfterOneWeek -> ONE_WEEK_MS
            closeTabsAfterOneMonth -> ONE_MONTH_MS
            else -> Long.MAX_VALUE
        }

    enum class TabView {
        GRID,
        LIST,
    }

    fun getTabViewPingString() = if (gridTabView) TabView.GRID.name else TabView.LIST.name

    enum class TabTimout {
        ONE_DAY,
        ONE_WEEK,
        ONE_MONTH,
        MANUAL,
    }

    fun getTabTimeoutPingString(): String =
        when {
            closeTabsAfterOneDay -> {
                TabTimout.ONE_DAY.name
            }
            closeTabsAfterOneWeek -> {
                TabTimout.ONE_WEEK.name
            }
            closeTabsAfterOneMonth -> {
                TabTimout.ONE_MONTH.name
            }
            else -> {
                TabTimout.MANUAL.name
            }
        }

    fun getTabTimeoutString(): String =
        when {
            closeTabsAfterOneDay -> {
                appContext.getString(R.string.close_tabs_after_one_day_summary)
            }
            closeTabsAfterOneWeek -> {
                appContext.getString(R.string.close_tabs_after_one_week_summary)
            }
            closeTabsAfterOneMonth -> {
                appContext.getString(R.string.close_tabs_after_one_month_summary)
            }
            else -> {
                appContext.getString(R.string.close_tabs_manually_summary)
            }
        }

    var whatsappLinkSharingEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_link_sharing),
            default = { FxNimbus.features.sentFromFirefox.value().enabled },
        )

    var linkSharingSettingsSnackbarShown by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_link_sharing_settings_snackbar),
            default = false,
        )

    /** Get the display string for the current open links in apps setting */
    fun getOpenLinksInAppsString(): String =
        when (openLinksInExternalApp) {
            appContext.getString(R.string.pref_key_open_links_in_apps_always) -> {
                if (lastKnownMode == BrowsingMode.Normal) {
                    appContext.getString(R.string.preferences_open_links_in_apps_always)
                } else {
                    appContext.getString(R.string.preferences_open_links_in_apps_ask)
                }
            }
            appContext.getString(R.string.pref_key_open_links_in_apps_ask) -> {
                appContext.getString(R.string.preferences_open_links_in_apps_ask)
            }
            else -> {
                appContext.getString(R.string.preferences_open_links_in_apps_never)
            }
        }

    /** Get the display string for the current remote settings server setting */
    fun getRemoteSettingsServerString(): String =
        when (remoteSettingsServer) {
            appContext.getString(R.string.remote_settings_server_prod) -> {
                appContext.getString(R.string.preferences_remote_settings_server_prod_label)
            }
            appContext.getString(R.string.remote_settings_server_stage) -> {
                appContext.getString(R.string.preferences_remote_settings_server_stage_label)
            }
            appContext.getString(R.string.remote_settings_server_dev) -> {
                appContext.getString(R.string.preferences_remote_settings_server_dev_label)
            }
            else -> {
                appContext.getString(R.string.preferences_remote_settings_server_prod_label)
            }
        }

    var shouldUseDarkTheme by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_dark_theme),
            default = false,
        )

    var shouldUseOledTheme by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_oled_theme),
            default = false,
        )

    var shouldFollowDeviceTheme by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_follow_device_theme),
            default = false,
        )

    var shouldUseHttpsOnly by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_https_only),
            default = false,
        )

    var shouldUseHttpsOnlyInAllTabs by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_https_only_in_all_tabs),
            default = true,
        )

    var shouldUseHttpsOnlyInPrivateTabsOnly by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_https_only_in_private_tabs),
            default = false,
        )

    var shouldUseTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection),
            default = true,
        )

    /**
     * When the 48 hours of the full trackers blocked animation started, in milliseconds since epoch, or `-1` if they
     * have not started.
     */
    var trackersBlockedAnimationStartTime by
        longPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_trackers_blocked_animation_start_time),
            default = -1L,
        )

    /** Whether the toolbar shows how many trackers were blocked after a page loads. */
    var shouldShowTrackersBlockedInToolbar by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_show_trackers_blocked_in_toolbar),
            default = {
                FxNimbus.features.trackersBlockedAnimation.value().mode != TrackersBlockedAnimationMode.CONTROL
            },
        )

    /** Whether no animation, instead of the subtle one, follows the 48 hours of the full trackers blocked animation. */
    var shouldUseFullThenNoneTrackersBlockedAnimation by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_trackers_blocked_full_then_none),
            default = {
                FxNimbus.features.trackersBlockedAnimation.value().mode == TrackersBlockedAnimationMode.FULL_THEN_NONE
            },
        )

    /** Which animations the toolbar shows for the trackers blocked on a page. */
    val trackersBlockedAnimationMode: TrackersBlockedAnimationMode
        get() =
            when {
                !shouldShowTrackersBlockedInToolbar -> TrackersBlockedAnimationMode.CONTROL
                shouldUseFullThenNoneTrackersBlockedAnimation -> TrackersBlockedAnimationMode.FULL_THEN_NONE
                else -> TrackersBlockedAnimationMode.FULL_THEN_SUBTLE
            }

    var shouldEnableGlobalPrivacyControl by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_privacy_enable_global_privacy_control),
            false,
        )

    /**
     * Declared as a function for performance purposes. This could be declared as a variable using booleanPreference
     * like other members of this class. However, doing so will make it so it will be initialized once Settings.kt is
     * first called, which in turn will call `isDefaultBrowserBlocking()`. This will lead to a performance regression
     * since that function can be expensive to call.
     */
    fun checkIfFenixIsDefaultBrowserOnAppResume(): Boolean {
        val prefKey = appContext.getPreferenceKey(R.string.pref_key_default_browser)
        val isDefaultBrowserNow = isDefaultBrowserBlocking()
        val wasDefaultBrowserOnLastResume = this.preferences.getBoolean(prefKey, isDefaultBrowserNow)
        this.preferences.edit { putBoolean(prefKey, isDefaultBrowserNow) }
        return isDefaultBrowserNow && !wasDefaultBrowserOnLastResume
    }

    /** This function is "blocking" since calling this can take approx. 30-40ms (timing taken on a G5+). */
    fun isDefaultBrowserBlocking(): Boolean {
        return Browsers.isDefaultBrowser(appContext)
    }

    val shouldUseAutoBatteryTheme by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_auto_battery_theme),
            default = false,
        )

    val useStandardTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_standard_option),
            true,
        )

    val useStrictTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_strict_default),
            false,
        )

    val useCustomTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_custom_option),
            false,
        )

    var strictAllowListBaselineTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_strict_allow_list_baseline),
            true,
        )

    var strictAllowListConvenienceTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_strict_allow_list_convenience),
            false,
        )

    var customAllowListBaselineTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_custom_allow_list_baseline),
            true,
        )

    var customAllowListConvenienceTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_custom_allow_list_convenience),
            false,
        )

    @VisibleForTesting(otherwise = PRIVATE)
    fun setStrictETP() {
        preferences.edit {
            putBoolean(
                appContext.getPreferenceKey(R.string.pref_key_tracking_protection_strict_default),
                true,
            )
        }
        preferences.edit {
            putBoolean(
                appContext.getPreferenceKey(R.string.pref_key_tracking_protection_standard_option),
                false,
            )
        }
        appContext.components.let {
            val policy = it.core.trackingProtectionPolicyFactory.createTrackingProtectionPolicy()
            it.useCases.settingsUseCases.updateTrackingProtection.invoke(policy)
            it.useCases.sessionUseCases.reload.invoke()
        }
    }

    val blockCookiesInCustomTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_custom_cookies),
            true,
        )

    var remoteSettingsServer by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_remote_settings_server),
            default = appContext.getString(R.string.remote_settings_server_prod),
        )

    var shouldShowTabSwipeCFR by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_toolbar_tab_swipe_cfr),
            default = false,
        )

    var hasShownTabSwipeCFR by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_toolbar_has_shown_tab_swipe_cfr),
            default = false,
        )

    val blockCookiesSelectionInCustomTrackingProtection by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_tracking_protection_custom_cookies_select),
            default = appContext.getString(R.string.total_protection),
        )

    val blockTrackingContentInCustomTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_custom_tracking_content),
            true,
        )

    val blockTrackingContentSelectionInCustomTrackingProtection by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_custom_tracking_content_select),
            appContext.getString(R.string.all),
        )

    val blockCryptominersInCustomTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_custom_cryptominers),
            true,
        )

    val blockFingerprintersInCustomTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_custom_fingerprinters),
            true,
        )

    val blockRedirectTrackersInCustomTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_redirect_trackers),
            true,
        )

    val blockSuspectedFingerprintersInCustomTrackingProtection by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_suspected_fingerprinters),
            true,
        )

    val blockSuspectedFingerprintersSelectionInCustomTrackingProtection by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_tracking_protection_suspected_fingerprinters_select),
            "private",
        )

    val blockSuspectedFingerprinters: Boolean
        get() {
            return blockSuspectedFingerprintersInCustomTrackingProtection &&
                blockSuspectedFingerprintersSelectionInCustomTrackingProtection == appContext.getString(R.string.all)
        }

    val blockSuspectedFingerprintersPrivateBrowsing: Boolean
        get() {
            return blockSuspectedFingerprintersInCustomTrackingProtection &&
                blockSuspectedFingerprintersSelectionInCustomTrackingProtection ==
                    appContext.getString(R.string.private_string)
        }

    /**
     * Prefer to use a fixed top toolbar when:
     * - a talkback service is enabled or
     * - switch access is enabled.
     *
     * This is automatically inferred based on the current system status. Not a setting in our app.
     */
    val shouldUseFixedTopToolbar: Boolean
        get() {
            return touchExplorationIsEnabled || switchServiceIsEnabled
        }

    var lastKnownMode: BrowsingMode = BrowsingMode.Normal
        get() {
            val lastKnownModeWasPrivate =
                preferences.getBoolean(
                    appContext.getPreferenceKey(R.string.pref_key_last_known_mode_private),
                    false,
                )

            return if (lastKnownModeWasPrivate) {
                BrowsingMode.Private
            } else {
                BrowsingMode.Normal
            }
        }
        set(value) {
            val lastKnownModeWasPrivate = (value == BrowsingMode.Private)

            preferences.edit {
                putBoolean(
                    appContext.getPreferenceKey(R.string.pref_key_last_known_mode_private),
                    lastKnownModeWasPrivate,
                )
            }

            field = value
        }

    /**
     * The state of the OS power saving (battery saver) mode the last time it was observed, or `null` if it has never
     * been observed. Persisted so that a change made while the app process was not running is still detected the next
     * time the app starts.
     */
    var lastKnownPowerSaveMode: Boolean?
        get() {
            val key = appContext.getPreferenceKey(R.string.pref_key_last_known_power_save_mode)

            return if (preferences.contains(key)) preferences.getBoolean(key, false) else null
        }
        set(value) {
            val key = appContext.getPreferenceKey(R.string.pref_key_last_known_power_save_mode)

            preferences.edit {
                if (value == null) remove(key) else putBoolean(key, value)
            }
        }

    var shouldDeleteBrowsingDataOnQuit by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_delete_browsing_data_on_quit),
            default = false,
        )

    var deleteOpenTabs by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_delete_open_tabs_now),
            default = true,
        )

    var deleteBrowsingHistory by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_delete_browsing_history_now),
            default = true,
        )

    var deleteCookies by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_delete_cookies_now),
            default = true,
        )

    var deleteCache by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_delete_caches_now),
            default = true,
        )

    var deleteSitePermissions by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_delete_permissions_now),
            default = true,
        )

    var deleteDownloads by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_delete_downloads_now),
            default = true,
        )

    /**
     * Defines the user's preferred behavior when deleting a downloaded file.
     *
     * This enum class represents the different actions that can be taken when a user initiates a deletion for a
     * download entry in the app. The preference is stored as an integer and can be retrieved or updated via the
     * `deleteDownloadBehavior` setting.
     *
     * @property value The integer value associated with each behavior.
     */
    enum class DeleteDownloadBehavior(val value: Int) {
        /** Deletes the file from the device's storage. */
        DELETE_FROM_DEVICE(0),

        /** Only removes the download entry from the app's history, leaving the file on the device. */
        REMOVE_FROM_HISTORY(1),

        /** Prompts the user to choose between deleting from the device or removing from history each time. */
        ASK_WHEN_DELETING(2);

        companion object {
            /**
             * Converts an integer value into its corresponding [DeleteDownloadBehavior] enum constant.
             *
             * If the integer does not match any known value, it defaults to [ASK_WHEN_DELETING].
             *
             * @param value The integer to convert.
             * @return The matching [DeleteDownloadBehavior] or the default.
             */
            fun fromInt(value: Int) = entries.firstOrNull { it.value == value } ?: ASK_WHEN_DELETING
        }
    }

    var deleteDownloadBehavior: DeleteDownloadBehavior
        get() =
            DeleteDownloadBehavior.fromInt(
                preferences.getInt(
                    appContext.getString(R.string.pref_key_downloads_delete_behavior_v2),
                    DeleteDownloadBehavior.ASK_WHEN_DELETING.value,
                )
            )
        set(value) = preferences.edit {
            putInt(
                appContext.getString(R.string.pref_key_downloads_delete_behavior_v2),
                value.value,
            )
        }

    var shouldUseBottomToolbar by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_toolbar_bottom),
            default = { FxNimbus.features.defaultBottomToolbar.value().enabled },
            persistDefaultIfNotExists = true,
        )

    var shouldUseExpandedToolbar by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_toolbar_expanded),
            default = { FxNimbus.features.defaultExpandedToolbar.value().enabled },
            persistDefaultIfNotExists = true,
        )

    val toolbarPosition: ToolbarPosition
        get() =
            if (shouldUseBottomToolbar) {
                ToolbarPosition.BOTTOM
            } else {
                ToolbarPosition.TOP
            }

    var shouldUseBottomTabStrip by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_tab_bar_bottom),
            default = false,
            persistDefaultIfNotExists = true,
        )

    val tabStripPosition: ToolbarPosition
        get() =
            if (shouldUseBottomTabStrip) {
                ToolbarPosition.BOTTOM
            } else {
                ToolbarPosition.TOP
            }

    val shouldShowTabStripAtTop: Boolean
        get() = isTabStripEnabled && tabStripPosition == ToolbarPosition.TOP

    val shouldShowTabStripAtBottom: Boolean
        get() = isTabStripEnabled && tabStripPosition == ToolbarPosition.BOTTOM

    /**
     * Check each active accessibility service to see if it can perform gestures, if any can, then it is *likely* a
     * switch service is enabled. We are assuming this to be the case based on #7486
     */
    val switchServiceIsEnabled: Boolean
        get() {
            val accessibilityManager =
                appContext.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager

            accessibilityManager?.getEnabledAccessibilityServiceList(0)?.let { activeServices ->
                for (service in activeServices) {
                    if (service.capabilities.and(CAPABILITY_CAN_PERFORM_GESTURES) == 1) {
                        return true
                    }
                }
            }

            return false
        }

    val touchExplorationIsEnabled: Boolean
        get() {
            val accessibilityManager =
                appContext.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
            return accessibilityManager?.isTouchExplorationEnabled ?: false
        }

    val accessibilityServicesEnabled: Boolean
        get() {
            return touchExplorationIsEnabled || switchServiceIsEnabled
        }

    /**
     * Checks if a specific type of browsing data is configured to be deleted on quit.
     *
     * @param type The [DeleteBrowsingDataOnQuitType] to check.
     * @return `true` if the data type is set to be deleted on quit, `false` otherwise.
     */
    fun getDeleteDataOnQuit(type: DeleteBrowsingDataOnQuitType): Boolean =
        preferences.getBoolean(type.getPreferenceKey(appContext), false)

    /**
     * Sets whether a specific type of browsing data should be deleted on quit.
     *
     * This function is used to configure the "Delete browsing data on quit" feature. It writes the user's choice to
     * `SharedPreferences` for the given data type. The value is later retrieved by `getDeleteDataOnQuit`.
     *
     * @param type The [DeleteBrowsingDataOnQuitType] to configure.
     * @param value `true` to enable deletion for this type on quit, `false` to disable it.
     */
    fun setDeleteDataOnQuit(type: DeleteBrowsingDataOnQuitType, value: Boolean) {
        preferences.edit { putBoolean(type.getPreferenceKey(appContext), value) }
    }

    /**
     * Checks if any browsing data type is configured to be deleted on quit.
     *
     * This function provides a quick way to determine if the "Delete browsing data on quit" feature is active in any
     * capacity. It iterates through all possible data types and returns `true` if at least one of them is set for
     * deletion.
     *
     * This is useful for UI components that need to know whether to display a general indicator that the feature is
     * enabled, without needing to know the specific details.
     *
     * @return `true` if one or more data types are set to be deleted on quit, `false` otherwise.
     */
    fun shouldDeleteAnyDataOnQuit() = DeleteBrowsingDataOnQuitType.entries.any { getDeleteDataOnQuit(it) }

    @VisibleForTesting(otherwise = PRIVATE)
    internal val loginsSecureWarningSyncCount =
        counterPreference(
            appContext.getPreferenceKey(R.string.pref_key_logins_secure_warning_sync),
            maxCount = 1,
        )

    @VisibleForTesting(otherwise = PRIVATE)
    internal val secureWarningCount =
        counterPreference(
            appContext.getPreferenceKey(R.string.pref_key_secure_warning),
            maxCount = 1,
        )

    fun incrementSecureWarningCount() = secureWarningCount.increment()

    fun incrementShowLoginsSecureWarningSyncCount() = loginsSecureWarningSyncCount.increment()

    val shouldShowSearchSuggestions by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_show_search_suggestions),
            default = true,
        )

    val shouldAutocompleteInAwesomebar by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_enable_autocomplete_urls),
            default = true,
        )

    /**
     * Whether default pinned top sites that are included in the application on the first run of the application have
     * been added.
     */
    var defaultPinnedTopSitesAdded by
        booleanPreference(
            appContext.getPreferenceKey(R.string.default_top_sites_added),
            default = false,
        )

    /**
     * Whether the default top sites that the user had already removed have been migrated over to the homescreen
     * blocklist. This applies to existing users that had their default top sites added to the user-pinned sites storage
     * before they were served as backfills from [FenixDefaultTopSitesProvider].
     */
    var removedDefaultPinnedTopSitesMigrated by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_removed_default_pinned_top_sites_migrated),
            default = false,
        )

    var shouldShowSearchSuggestionsInPrivate by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_show_search_suggestions_in_private),
            default = false,
        )

    /** Indicates if the user have enabled trending search in search suggestions. */
    internal var trendingSearchSuggestionsEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_show_trending_search_suggestions),
            default = true,
        )

    /** Indicates if the user have enabled recent search in the search suggestions setting preference. */
    internal var shouldShowRecentSearchSuggestions by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_show_recent_search_suggestions),
            default = true,
        )

    /** Indicates if shortcut suggestions should be shown when searching from a website. */
    var shouldShowShortcutSuggestions by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_search_shortcut_suggestions),
            default = { FxNimbus.features.topSitesSuggestions.value().enabled },
        )

    var showSearchSuggestionsInPrivateOnboardingFinished by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_show_search_suggestions_in_private_onboarding),
            default = false,
        )

    var shouldShowOpenInAppBanner by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_should_show_open_in_app_banner),
            default = true,
        )

    val shouldShowOpenInAppCfr: Boolean
        get() = canShowCfr && shouldShowOpenInAppBanner

    var shouldShowAutoCloseTabsBanner by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_should_show_auto_close_tabs_banner),
            default = true,
        )

    var shouldShowLockPbmBanner by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_should_show_lock_pbm_banner),
            true,
        )

    var shouldShowInactiveTabsOnboardingPopup by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_should_show_inactive_tabs_popup),
            default = true,
        )

    /** Indicates if the auto-close dialog for inactive tabs has been dismissed before. */
    var hasInactiveTabsAutoCloseDialogBeenDismissed by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_has_inactive_tabs_auto_close_dialog_dismissed),
            default = false,
        )

    /**
     * Indicates if the auto-close dialog should be visible based on if the user has dismissed it before
     * [hasInactiveTabsAutoCloseDialogBeenDismissed], if the minimum number of tabs has been accumulated [numbersOfTabs]
     * and if the auto-close setting is already set to [closeTabsAfterOneMonth].
     */
    fun shouldShowInactiveTabsAutoCloseDialog(numbersOfTabs: Int): Boolean {
        return !hasInactiveTabsAutoCloseDialogBeenDismissed &&
            numbersOfTabs >= INACTIVE_TAB_MINIMUM_TO_SHOW_AUTO_CLOSE_DIALOG &&
            !closeTabsAfterOneMonth
    }

    /** Returns a sitePermissions action for the provided [feature]. */
    fun getSitePermissionsPhoneFeatureAction(
        feature: PhoneFeature,
        default: Action = Action.ASK_TO_ALLOW,
    ) = preferences.getInt(feature.getPreferenceKey(appContext), default.toInt()).toAction()

    /**
     * Saves the user selected autoplay setting.
     *
     * Under the hood, autoplay is represented by two settings, [AUTOPLAY_AUDIBLE] and [AUTOPLAY_INAUDIBLE]. The user
     * selection cannot be inferred from the combination of these settings because, while on [AUTOPLAY_ALLOW_ON_WIFI],
     * they will be indistinguishable from either [AUTOPLAY_ALLOW_ALL] or [AUTOPLAY_BLOCK_ALL]. Because of this, we are
     * forced to save the user selected setting as well.
     */
    fun setAutoplayUserSetting(autoplaySetting: Int) {
        preferences.edit { putInt(AUTOPLAY_USER_SETTING, autoplaySetting) }
    }

    /**
     * Gets the user selected autoplay setting.
     *
     * Under the hood, autoplay is represented by two settings, [AUTOPLAY_AUDIBLE] and [AUTOPLAY_INAUDIBLE]. The user
     * selection cannot be inferred from the combination of these settings because, while on [AUTOPLAY_ALLOW_ON_WIFI],
     * they will be indistinguishable from either [AUTOPLAY_ALLOW_ALL] or [AUTOPLAY_BLOCK_ALL]. Because of this, we are
     * forced to save the user selected setting as well.
     */
    fun getAutoplayUserSetting() = preferences.getInt(AUTOPLAY_USER_SETTING, AUTOPLAY_BLOCK_AUDIBLE)

    private fun getSitePermissionsPhoneFeatureAutoplayAction(
        feature: PhoneFeature,
        default: AutoplayAction = AutoplayAction.BLOCKED,
    ) = preferences.getInt(feature.getPreferenceKey(appContext), default.toInt()).toAutoplayAction()

    /** Sets a sitePermissions action for the provided [feature]. */
    fun setSitePermissionsPhoneFeatureAction(
        feature: PhoneFeature,
        value: Action,
    ) {
        preferences.edit { putInt(feature.getPreferenceKey(appContext), value.toInt()) }
    }

    fun getSitePermissionsCustomSettingsRules(): SitePermissionsRules {
        return SitePermissionsRules(
            notification = getSitePermissionsPhoneFeatureAction(PhoneFeature.NOTIFICATION),
            microphone = getSitePermissionsPhoneFeatureAction(PhoneFeature.MICROPHONE),
            location = getSitePermissionsPhoneFeatureAction(PhoneFeature.LOCATION),
            camera = getSitePermissionsPhoneFeatureAction(PhoneFeature.CAMERA),
            autoplayAudible =
                getSitePermissionsPhoneFeatureAutoplayAction(
                    feature = PhoneFeature.AUTOPLAY_AUDIBLE,
                    default = AutoplayAction.BLOCKED,
                ),
            autoplayInaudible =
                getSitePermissionsPhoneFeatureAutoplayAction(
                    feature = PhoneFeature.AUTOPLAY_INAUDIBLE,
                    default = AutoplayAction.ALLOWED,
                ),
            persistentStorage = getSitePermissionsPhoneFeatureAction(PhoneFeature.PERSISTENT_STORAGE),
            crossOriginStorageAccess = getSitePermissionsPhoneFeatureAction(PhoneFeature.CROSS_ORIGIN_STORAGE_ACCESS),
            mediaKeySystemAccess = getSitePermissionsPhoneFeatureAction(PhoneFeature.MEDIA_KEY_SYSTEM_ACCESS),
            localDeviceAccess = getSitePermissionsPhoneFeatureAction(PhoneFeature.LOCAL_DEVICE_ACCESS),
            localNetworkAccess = getSitePermissionsPhoneFeatureAction(PhoneFeature.LOCAL_NETWORK_ACCESS),
        )
    }

    fun setSitePermissionSettingListener(lifecycleOwner: LifecycleOwner, listener: () -> Unit) {
        val sitePermissionKeys =
            listOf(
                    PhoneFeature.NOTIFICATION,
                    PhoneFeature.MICROPHONE,
                    PhoneFeature.LOCATION,
                    PhoneFeature.CAMERA,
                    PhoneFeature.AUTOPLAY_AUDIBLE,
                    PhoneFeature.AUTOPLAY_INAUDIBLE,
                    PhoneFeature.PERSISTENT_STORAGE,
                    PhoneFeature.CROSS_ORIGIN_STORAGE_ACCESS,
                    PhoneFeature.MEDIA_KEY_SYSTEM_ACCESS,
                    PhoneFeature.LOCAL_DEVICE_ACCESS,
                    PhoneFeature.LOCAL_NETWORK_ACCESS,
                )
                .map { it.getPreferenceKey(appContext) }

        preferences.registerOnSharedPreferenceChangeListener(lifecycleOwner) { _, key ->
            if (key in sitePermissionKeys) listener.invoke()
        }
    }

    var shouldShowVoiceSearch by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_show_voice_search),
            default = true,
        )

    /** Tracks whether we need to check for camera permissions before using the QR code scanner. */
    var shouldShowCameraPermissionPrompt by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_camera_permissions_needed),
            default = true,
        )

    /**
     * Sets the state of permissions that have been checked, where [false] denotes already checked and [true] denotes
     * needing to check. See [shouldShowCameraPermissionPrompt].
     */
    var setCameraPermissionNeededState by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_camera_permissions_needed),
            default = true,
        )

    /**
     * Whether this device supports the application's own autofill, password management, and password and credit card
     * sync. Always true except on Android Automotive OS, where the `automotive-sensitive-data` Nimbus feature must be
     * enabled.
     */
    val isAutofillSupported: Boolean by lazy {
        !appContext.isAndroidAutomotiveAvailable() || FxNimbus.features.automotiveSensitiveData.value().enabled
    }

    var shouldPromptToSaveLogins by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_save_logins),
            default = { isAutofillSupported },
        )

    var shouldAutofillLogins by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_autofill_logins),
            default = { isAutofillSupported },
        )

    /**
     * Whether the engine can fill a saved login without the user selecting it, e.g. when the page loads. Always false
     * on Android Automotive OS, where the user has to authenticate before a password is filled, so logins can only be
     * filled from the select login prompt.
     */
    val shouldAutofillLoginsWithoutPrompt: Boolean
        get() = shouldAutofillLogins && !appContext.isAndroidAutomotiveAvailable()

    /**
     * In Bug 1853113, we changed the type of [searchWidgetInstalled] from int to boolean without changing the pref key,
     * now we have to migrate users that were using the previous type int to the new one boolean. The migration will
     * only happens if pref_key_search_widget_installed is detected.
     */
    fun migrateSearchWidgetInstalledPrefIfNeeded() {
        val oldKey = "pref_key_search_widget_installed"
        val installedCount =
            try {
                preferences.getInt(oldKey, 0)
            } catch (e: ClassCastException) {
                0
            }

        if (installedCount > 0) {
            searchWidgetInstalled = true
            preferences.edit { remove(oldKey) }
        }
    }

    var searchWidgetInstalled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_search_widget_installed_2),
            default = false,
        )

    /** The IDs of the search widgets on the home screen at the last check, used to detect newly added widgets. */
    var searchWidgetIds by
        stringSetPreference(
            appContext.getPreferenceKey(R.string.pref_key_search_widget_ids),
            default = setOf(),
        )

    /** The app version code that last published the generated search bar widget previews. */
    var searchBarWidgetPreviewsVersion by
        intPreference(
            appContext.getPreferenceKey(R.string.pref_key_search_bar_widget_previews_version),
            default = 0,
        )

    /** Indicates if the "pocket_recommendations" database has been deleted. */
    private var hasDeletedLegacyPocketDatabase by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_deleted_legacy_pocket_database),
            default = false,
        )

    /**
     * Deletes the "pocket_recommendations" database left behind on existing application after the legacy Pocket feature
     * was removed.
     */
    fun deletePocketDatabaseIfNeeded() {
        if (!hasDeletedLegacyPocketDatabase) {
            appContext.deleteDatabase("pocket_recommendations")
            hasDeletedLegacyPocketDatabase = true
        }
    }

    /** Indicates if the `report_site_domains_preferences` DataStore has been deleted. */
    private var hasDeletedReportSiteDomainsDataStore by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_deleted_report_site_domains_datastore),
            default = false,
        )

    /**
     * Deletes the `report_site_domains_preferences` DataStore left behind on existing application after the legacy
     * cookie banner feature was removed.
     */
    fun deleteReportSiteDomainsDataStoreIfNeeded() {
        if (!hasDeletedReportSiteDomainsDataStore) {
            File(appContext.filesDir, "datastore/report_site_domains_preferences.preferences_pb").delete()
            hasDeletedReportSiteDomainsDataStore = true
        }
    }

    fun incrementNumTimesPrivateModeOpened() = numTimesPrivateModeOpened.increment()

    private val numTimesPrivateModeOpened =
        counterPreference(appContext.getPreferenceKey(R.string.pref_key_private_mode_opened))

    var openLinksInExternalAppOld by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_open_links_in_external_app_old),
            default = true,
        )

    /** Check to see if we should open the link in an external app */
    fun shouldOpenLinksInApp(isCustomTab: Boolean = false): Boolean {
        return when (openLinksInExternalApp) {
            appContext.getString(R.string.pref_key_open_links_in_apps_always) -> true
            appContext.getString(R.string.pref_key_open_links_in_apps_ask) -> true
            // Some applications will not work if custom tab never open links in apps, return true if it's custom tab
            appContext.getString(R.string.pref_key_open_links_in_apps_never) -> isCustomTab
            else -> false
        }
    }

    /** Check to see if we need to prompt the user if the link can be opened in an external app */
    fun shouldPromptOpenLinksInApp(): Boolean {
        return when (openLinksInExternalApp) {
            appContext.getString(R.string.pref_key_open_links_in_apps_always) -> false
            appContext.getString(R.string.pref_key_open_links_in_apps_ask) -> true
            appContext.getString(R.string.pref_key_open_links_in_apps_never) -> true
            else -> true
        }
    }

    var openLinksInExternalApp by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_open_links_in_apps),
            default =
                when (openLinksInExternalAppOld) {
                    true -> appContext.getString(R.string.pref_key_open_links_in_apps_ask)
                    false -> appContext.getString(R.string.pref_key_open_links_in_apps_never)
                },
        )

    var openLinksInVideoSharing by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_open_links_in_video_sharing),
            default = appContext.getString(R.string.pref_key_open_links_in_video_sharing_never),
        )

    /** Check to see if we should open a video sharing site link in its app */
    fun shouldOpenVideoSharingInApp(): Boolean {
        return when (openLinksInVideoSharing) {
            appContext.getString(R.string.pref_key_open_links_in_video_sharing_always) -> true
            appContext.getString(R.string.pref_key_open_links_in_video_sharing_ask) -> true
            else -> false
        }
    }

    /** Check to see if we need to prompt the user before opening a video sharing site link in its app */
    fun shouldPromptOpenVideoSharingInApp(): Boolean {
        return openLinksInVideoSharing == appContext.getString(R.string.pref_key_open_links_in_video_sharing_ask)
    }

    /** Whether the Open Links in Video Sharing has been migrated. */
    @VisibleForTesting
    internal var hasMigratedOpenLinksInVideoSharing by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_open_links_in_video_sharing_migrated),
            default = false,
        )

    /**
     * Seeds [openLinksInVideoSharing] from the global [openLinksInExternalApp] once the feature is enabled. Only the
     * "always" choice carries over; any other value is left unset. Never overwrites a value the user already set.
     *
     * @param isVideoSharingFeatureEnabled Whether the video sharing browser-first feature is enabled.
     */
    fun migrateOpenLinksInVideoSharingIfNeeded(isVideoSharingFeatureEnabled: Boolean) {
        if (!isVideoSharingFeatureEnabled) return
        if (hasMigratedOpenLinksInVideoSharing) return

        val videoSharingKey = appContext.getPreferenceKey(R.string.pref_key_open_links_in_video_sharing)
        if (
            !preferences.contains(videoSharingKey) &&
                openLinksInExternalApp == appContext.getString(R.string.pref_key_open_links_in_apps_always)
        ) {
            openLinksInVideoSharing = appContext.getString(R.string.pref_key_open_links_in_video_sharing_always)
        }

        hasMigratedOpenLinksInVideoSharing = true
    }

    /** Whether the in-development open links in video sharing sites preference is revealed via secret settings. */
    var openLinksInVideoSharingFeatureEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_open_links_in_video_sharing_feature_enabled),
            default = false,
        )

    var overrideFxAServer by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_override_fxa_server),
            default = "",
        )

    var useReactFxAServer by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_use_react_fxa),
            default = false,
        )

    var overrideSyncTokenServer by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_override_sync_tokenserver),
            default = "",
        )

    var overridePushServer by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_override_push_server),
            default = "",
        )

    var overrideAmoUser by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_override_amo_user),
            default = "",
        )

    var overrideAmoCollection by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_override_amo_collection),
            default = "",
        )

    var enableGeckoLogs by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_enable_gecko_logs),
            default = Config.channel.isDebug,
        )

    fun amoCollectionOverrideConfigured(): Boolean {
        return overrideAmoUser.isNotEmpty() || overrideAmoCollection.isNotEmpty()
    }

    var topSitesSize by
        intPreference(
            appContext.getPreferenceKey(R.string.pref_key_top_sites_size),
            default = 0,
        )

    val topSitesMaxLimit by
        intPreference(
            appContext.getPreferenceKey(R.string.pref_key_top_sites_max_limit),
            default = TOP_SITES_MAX_COUNT,
        )

    var openTabsCount by
        intPreference(
            appContext.getPreferenceKey(R.string.pref_key_open_tabs_count),
            0,
        )

    var openPrivateTabsCount by
        intPreference(
            appContext.getPreferenceKey(R.string.pref_key_open_private_tabs_count),
            0,
        )

    var mobileBookmarksSize by
        intPreference(
            appContext.getPreferenceKey(R.string.pref_key_mobile_bookmarks_size),
            0,
        )

    var desktopBookmarksSize by
        intPreference(
            appContext.getPreferenceKey(R.string.pref_key_desktop_bookmarks_size),
            0,
        )

    /** Storing number of installed add-ons for telemetry purposes */
    var installedAddonsCount by
        intPreference(
            appContext.getPreferenceKey(R.string.pref_key_installed_addons_count),
            0,
        )

    /**
     * Storing the list of installed add-ons for telemetry purposes Addons are separated by a comma, e.g.
     * "addon1,addon2,addon3"
     */
    var installedAddonsList by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_installed_addons_list),
            default = "",
        )

    /**
     * URLs from the user's history that contain this search param will be hidden. The value is a string with one of the
     * following forms:
     * - "" (empty) - Disable this feature
     * - "key" - Search param named "key" with any or no value
     * - "key=" - Search param named "key" with no value
     * - "key=value" - Search param named "key" with value "value"
     */
    val frecencyFilterQuery by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_frecency_filter_query),
            default = "mfadid=adm", // Parameter provided by adM
        )

    /** Storing number of enabled add-ons for telemetry purposes */
    var enabledAddonsCount by
        intPreference(
            appContext.getPreferenceKey(R.string.pref_key_enabled_addons_count),
            0,
        )

    /** Storing the list of enabled add-ons for telemetry purposes */
    var enabledAddonsList by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_enabled_addons_list),
            default = "",
        )

    var isPullToRefreshEnabledInBrowser by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_website_pull_to_refresh),
            default = true,
        )

    var isSearchOptimizationEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_search_optimization_feature),
            default = { FxNimbus.features.searchOptimizationOption.value().enabled },
        )

    var shouldShowSearchOptimizationCards by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_search_optimization_cards),
            default = { isSearchOptimizationEnabled },
        )

    var shouldShowSearchOptimizationStockCard by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_search_optimization_stocks),
            default = { FxNimbus.features.searchOptimizationOption.value().showStocksCard },
        )

    var shouldShowSearchOptimizationFlightCard by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_search_optimization_flights),
            default = { FxNimbus.features.searchOptimizationOption.value().showFlightsCard },
        )

    var shouldShowSearchOptimizationSportCard by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_search_optimization_sports),
            default = { FxNimbus.features.searchOptimizationOption.value().showSportsCard },
        )

    var isTabStripEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_tab_strip_show),
            default =
                FxNimbus.features.tabStrip.value().enabled &&
                    (isTabStripEligible(appContext) || FxNimbus.features.tabStrip.value().allowOnAllDevices),
        )

    var isDynamicToolbarEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_dynamic_toolbar),
            default = true,
        )

    var useNewDynamicToolbarBehaviour by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_use_scroll_data_for_dynamic_toolbar),
            default = false,
        )
    var isSwipeToolbarToSwitchTabsEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_swipe_toolbar_switch_tabs),
            default = true,
        )

    var isSwipeToolbarToShowTabsEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_swipe_toolbar_show_tabs),
            default = true,
        )

    /** Address Sync feature. */
    @Suppress("DEPRECATION")
    var isAddressSyncEnabled by
        featureFlagBooleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_address_sync),
            defaultValue = true,
            featureFlag = isAddressFeatureEnabled(appContext),
        )

    @Suppress("DEPRECATION")
    var addressFeature by
        featureFlagBooleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_show_address_feature),
            defaultValue = true,
            featureFlag = isAddressFeatureEnabled(appContext),
        )

    /** Returns true if the the device has the prerequisites to enable the tab strip. */
    private fun isTabStripEligible(context: Context): Boolean {
        // Tab Strip is currently disabled on foldable devices, while we work on improving the
        // Homescreen / Toolbar / Browser screen to better support the feature. There is also
        // an emulator bug that causes the doesDeviceHaveHinge check to return true on emulators,
        // causing it to be disabled on emulator tablets for API 34 and below.
        // https://issuetracker.google.com/issues/296162661
        return context.isLargeScreenSize() && !context.doesDeviceHaveHinge()
    }

    /** Show the Addresses autofill feature. */
    private fun isAddressFeatureEnabled(context: Context): Boolean {
        val locale = LocaleManager.getCurrentLocale(context) ?: LocaleManager.getSystemDefault()
        val debugRepository =
            if (Config.channel.isNightlyOrDebug) {
                SharedPrefsAddressesDebugRegionRepository(context)
            } else {
                EmptyAddressesDebugRegionRepository()
            }

        val featureGate = RegionAddressFeatureGate(locale, debugRepository)
        return featureGate.isAddressFeatureEnabled()
    }

    var signedInFxaAccount by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_fxa_signed_in),
            default = false,
        )

    /**
     * Storing the user choice from the "Payment methods" settings for whether save and autofill cards should be enabled
     * or not. If set to `true` when the user focuses on credit card fields in the webpage an Android prompt letting her
     * select the card details to be automatically filled will appear.
     */
    var shouldAutofillCreditCardDetails by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_credit_cards_save_and_autofill_cards),
            default = { isAutofillSupported },
        )

    /**
     * Feature flag that indicates if the save credit card prompt can save the security code. The same value is passed
     * to the engine so that Gecko captures the security code only when this is true.
     */
    var isCreditCardSecurityCodeEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_credit_cards_enable_security_code),
            default = { FxNimbus.features.creditCardSecurityCode.value().enabled },
        )

    /** Stores the user choice from the "Save security codes" toggle in the save credit card prompt. */
    var shouldSaveCreditCardSecurityCode by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_credit_cards_save_security_code),
            default = true,
        )

    /**
     * Stores the user choice from the "Autofill Addresses" settings for whether save and autofill addresses should be
     * enabled or not. If set to `true` when the user focuses on address fields in a webpage an Android prompt is shown,
     * allowing the selection of an address details to be automatically filled in the webpage fields.
     */
    var shouldAutofillAddressDetails by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_addresses_save_and_autofill_addresses),
            default = { isAutofillSupported },
        )

    /** Indicates if the Contile functionality should be visible. */
    var showContileFeature by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_contile),
            default = true,
        )

    /** Blocklist used to filter items from the home screen that have previously been removed. */
    var homescreenBlocklist by
        stringSetPreference(
            appContext.getPreferenceKey(R.string.pref_key_home_blocklist),
            default = setOf(),
        )

    /**
     * Returns whether onboarding should be shown to the user.
     *
     * @param hasUserBeenOnboarded Boolean to indicate whether the user has been onboarded.
     * @param featureEnabled Boolean to indicate whether the feature is enabled.
     * @param forceOnboardingForBenchmark Boolean that opts a Baseline Profile generator back into onboarding. In
     *   benchmark builds onboarding is suppressed by default so generators don't spend emulator time dismissing it;
     *   ignored in every shipped build.
     */
    fun shouldShowOnboarding(
        hasUserBeenOnboarded: Boolean,
        featureEnabled: Boolean = onboardingFeatureEnabled,
        forceOnboardingForBenchmark: Boolean = false,
    ): Boolean {
        if (isBenchmarkBuild && !forceOnboardingForBenchmark) {
            return false
        }

        val shouldShowByDefaultConditions = featureEnabled && !hasUserBeenOnboarded

        val shouldShow = shouldShowByDefaultConditions || enablePersistentOnboarding

        if (shouldShow) {
            FxNimbus.features.junoOnboarding.recordExposure()
        }

        return shouldShow
    }

    /**
     * Secret setting preference that forces the onboarding flow to be shown every time `HomeActivity` is created. When
     * `true`, onboarding is displayed on each launch; when `false`, onboarding is only shown based on the default
     * conditions.
     *
     * Build specific onboarding cards configuration (as defined in `onboarding.yaml.fml`) still applies.
     */
    var enablePersistentOnboarding by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_enable_persistent_onboarding),
            default = false,
        )

    /** Indicates if the onboarding feature is enabled. */
    var onboardingFeatureEnabled = FeatureFlags.onboardingFeatureEnabled

    /** The current onboarding page index. */
    var onboardingCurrentPageIndex by
        intPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_onboarding_current_page_index),
            default = 0,
        )

    /** The completion timestamp of the initial onboarding flow. */
    var onboardingCompletedTimestamp: Long by
        longPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_onboarding_completed_timestamp),
            default = -1L,
        )

    /** Records the current time as the completion timestamp of the initial onboarding flow. */
    fun recordOnboardingCompleted() {
        onboardingCompletedTimestamp = currentTimeMillis()
    }

    /** Indicates if the continuous onboarding feature is enabled. */
    var continuousOnboardingFeatureEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_continuous_onboarding_enabled),
            default = { FxNimbus.features.continuousOnboarding.value().enabled },
        )

    /**
     * Whether the pairing sync card can be shown during initial onboarding for users whose Firefox install is
     * attributed to a pairing campaign link.
     */
    var isPairingSignInPromptEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_is_pairing_sign_in_prompt_enabled),
            default = { FxNimbus.features.pairingSigninPrompt.value().enabled },
        )

    /** The completion timestamp of the second day of continuous onboarding. */
    var secondDayOnboardingCompletedTimestamp by
        longPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_continuous_onboarding_day_two_completed_timestamp),
            default = -1L,
        )

    /** The completion timestamp of the third day of continuous onboarding. */
    var thirdDayOnboardingCompletedTimestamp by
        longPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_continuous_onboarding_day_three_completed_timestamp),
            default = -1L,
        )

    /** The completion timestamp of the fifth day of continuous onboarding. */
    var fifthDayOnboardingCompletedTimestamp by
        longPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_continuous_onboarding_day_five_completed_timestamp),
            default = -1L,
        )

    /** The completion timestamp of the seventh day of continuous onboarding. */
    var seventhDayOnboardingCompletedTimestamp by
        longPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_continuous_onboarding_day_seven_completed_timestamp),
            default = -1L,
        )

    /** Indicates if continuous onboarding has been completed, meaning its final day-7 stage has finished. */
    val continuousOnboardingCompleted: Boolean
        get() = seventhDayOnboardingCompletedTimestamp != -1L

    /** Indicates if the migrate onboarding state feature is enabled. */
    var migrateOnboardingStateFeatureEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_migrate_onboarding_state_enabled),
            default = { FxNimbus.features.migrateOnboardingState.value().enabled },
        )

    /** Indicates if the marketing onboarding card should be shown to the user. */
    var shouldShowMarketingOnboarding by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_should_show_marketing_onboarding),
            default = false,
        )

    var shouldUseMinimalBottomToolbarWhenEnteringText by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_use_minimal_bottom_toolbar_while_entering_text),
            default = { FxNimbus.features.minimalAddressbar.value().atBottomWhileEnteringText },
        )

    /** Indicates whether or not to use remote server search configuration. */
    var useRemoteSearchConfiguration by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_use_remote_search_configuration),
            default = { FxNimbus.features.remoteSearchConfiguration.value().enabled },
        )

    /**
     * Indicates whether to read search configuration from the `search-config-v3` Remote Settings collection instead of
     * `search-config-v2`.
     */
    var useSearchConfigV3 by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_use_search_config_v3),
            default = { FxNimbus.features.searchConfigV3.value().enabled },
        )

    /** Get the current mode for how https-only is enabled. */
    fun getHttpsOnlyMode(): HttpsOnlyMode {
        return if (!shouldUseHttpsOnly) {
            HttpsOnlyMode.DISABLED
        } else if (shouldUseHttpsOnlyInPrivateTabsOnly) {
            HttpsOnlyMode.ENABLED_PRIVATE_ONLY
        } else {
            HttpsOnlyMode.ENABLED
        }
    }

    var setAsDefaultGrowthSent by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_growth_set_as_default),
            default = false,
        )

    var firstWeekSeriesGrowthSent by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_growth_first_week_series_sent),
            default = false,
        )

    var firstWeekPostInstallLastThreeDaysActivitySent by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_first_week_post_install_last_three_days_activity_sent),
            default = false,
        )

    var firstWeekPostInstallRecurrentActivitySent by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_first_week_post_install_recurrent_activity_sent),
            default = false,
        )

    var firstWeekPostInstallEverydayActivityAndSetToDefaultSent by
        booleanPreference(
            key =
                appContext.getPreferenceKey(
                    R.string.pref_key_first_week_post_install_everyday_activity_and_set_to_default_sent
                ),
            default = false,
        )

    var firstWeekPostInstallIsBrowserSetToDefaultDuringFirstFourDays by
        booleanPreference(
            key =
                appContext.getPreferenceKey(
                    R.string.pref_key_first_week_post_install_is_browser_set_to_default_during_first_four_days
                ),
            default = false,
        )

    var firstWeekDaysOfUseGrowthData by
        stringSetPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_growth_first_week_days_of_use),
            default = setOf(),
        )

    var adClickGrowthSent by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_growth_ad_click_sent),
            default = false,
        )

    var firstDayUsageTimeGrowthData by
        longPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_growth_usage_time),
            default = -1,
        )

    var usageTimeGrowthSent by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_growth_usage_time_sent),
            default = false,
        )

    var resumeGrowthLastSent by
        longPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_growth_resume_last_sent),
            default = 0,
        )

    var uriLoadGrowthLastSent by
        longPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_growth_uri_load_last_sent),
            default = 0,
        )

    /** Indicates if the extensions status should be shown in the menu opened for custom tabs. */
    var shouldShowCustomTabExtensions by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_should_show_custom_tab_extensions),
            default = false,
        )

    /** Indicates if the Homepage as a New Tab is enabled. */
    var enableHomepageAsNewTab by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_homepage_as_new_tab),
            default = { FxNimbus.features.homepageAsNewTab.value().enabled },
        )

    /** Indicates if the Homepage Search Bar is enabled. */
    var enableHomepageSearchBar by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_homepage_searchbar2),
            default = false,
        )

    /**
     * Indicates if the homepage search bar should replace the address bar. The homepage search bar is only laid out in
     * the middle of the homepage while the address bar is at the top.
     */
    val isHomepageMiddleSearchEnabled: Boolean
        get() = enableHomepageSearchBar && toolbarPosition == ToolbarPosition.TOP

    /** Indicates if the Mozilla Ads Client for Sponsored Stories is enabled. */
    var enableAdsClientForStories by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_ads_client_for_stories),
            default = { FxNimbus.features.adsClientForStories.value().enabled },
        )

    /** Indicates if the regional default shortcuts are enabled. */
    val enableRegionalDefaultShortcuts: Boolean
        get() = FxNimbus.features.regionalDefaultShortcuts.value().enabled

    /** Indicates if videos are shown in picture-in-picture by cloning them into a window of their own. */
    var enablePictureInPictureWindow by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_picture_in_picture_window),
            default = { FxNimbus.features.pictureInPictureWindow.value().enabled },
        )

    /** Indicates if videos can be shown in a picture-in-picture window of their own on this device. */
    val isPictureInPictureWindowAvailable: Boolean
        get() =
            enablePictureInPictureWindow &&
                appContext.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)

    /** Indicates if the Homepage Weather Widget is enabled. */
    var enableHomepageWeatherWidget by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_homepage_weather_widget),
            default = { FxNimbus.features.homepageWeatherWidget.value().enabled },
        )

    /** Indicates if the Homepage Weather Widget should be visible on the homepage. */
    var showHomepageWeatherWidget by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_show_homepage_weather_widget),
            default = true,
        )

    /** Indicates if the Homepage Wrexham Widget should be visible on the homepage. */
    var showHomepageWrexhamWidget by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_show_homepage_wrexham_widget),
            default = { isWrexhamWidgetDefaultOn },
        )

    /** Indicates if the user should have the Homepage Wrexham Widget shown by default. */
    var isWrexhamWidgetDefaultOn by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_wrexham_widget_default_on),
            default = false,
        )

    /** Adjust Activated User sent */
    var growthUserActivatedSent by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_growth_user_activated_sent),
            default = false,
        )

    /** Font List Telemetry Ping Sent */
    var numFontListSent by
        intPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_num_font_list_sent),
            default = 0,
        )

    /** Indicates how many days in the first week user searched in the app. */
    var growthEarlySearchUsed by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_growth_early_search),
            default = false,
        )

    /**
     * Indicates if hidden engines were restored due to migration to unified search settings UI. Should be removed once
     * we expect the majority of the users to migrate. Tracking: https://bugzilla.mozilla.org/show_bug.cgi?id=1850767
     */
    var hiddenEnginesRestored: Boolean by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_hidden_engines_restored),
            default = false,
        )

    /** Indicates if Firefox Suggest is enabled. */
    @Suppress("DEPRECATION")
    var enableFxSuggest by
        lazyFeatureFlagBooleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_fxsuggest),
            defaultValue = { FxNimbus.features.fxSuggest.value().enabled },
            featureFlag = FeatureFlags.FX_SUGGEST,
        )

    /** Indicates if boosting AMP/wiki suggestions is enabled. */
    val boostAmpWikiSuggestions: Boolean
        get() = FxNimbus.features.fxSuggest.value().boostAmpWiki

    /** Indicates first time engaging with signup */
    var isFirstTimeEngagingWithSignup: Boolean by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_first_time_engage_with_signup),
            default = true,
        )

    /**
     * Indicates if the user has chosen to show sponsored search suggestions in the awesomebar. The default value is
     * computed lazily, and based on whether Firefox Suggest is enabled.
     */
    @Suppress("DEPRECATION")
    var showSponsoredSuggestions by
        lazyFeatureFlagBooleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_show_sponsored_suggestions),
            defaultValue = { enableFxSuggest },
            featureFlag = FeatureFlags.FX_SUGGEST,
        )

    /**
     * Indicates if the user has chosen to show search suggestions for web content in the awesomebar. The default value
     * is computed lazily, and based on whether Firefox Suggest is enabled.
     */
    @Suppress("DEPRECATION")
    var showNonSponsoredSuggestions by
        lazyFeatureFlagBooleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_show_nonsponsored_suggestions),
            defaultValue = { enableFxSuggest },
            featureFlag = FeatureFlags.FX_SUGGEST,
        )

    /**
     * Indicates that the user does not want warned of a translations model download while in data saver mode and using
     * mobile data.
     */
    var ignoreTranslationsDataSaverWarning by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_ignore_translations_data_saver_warning),
            default = false,
        )

    /** Indicates whether Email Mask is enabled or not. */
    var isEmailMaskFeatureEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_email_masks),
            default = { FxNimbus.features.emailMasks.value().enabled },
        )

    /**
     * Indicates whether we should suggest using Relay email masks.
     *
     * This is separate from [isEmailMaskFeatureEnabled] so turning suggestions off does not hide the feature from
     * Settings. This is controlled by the user.
     */
    var isEmailMaskSuggestionEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_email_mask_suggestion),
            default = true,
        )

    /** Indicates if the email mask CFR should be shown. */
    var shouldShowEmailMaskCfr by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_should_show_email_mask_cfr),
            default = true,
        )

    /** Indicates if the feature to close synced tabs is enabled. */
    val enableCloseSyncedTabs: Boolean
        get() = FxNimbus.features.remoteTabManagement.value().closeTabsEnabled

    /**
     * Returns the height of the browser toolbar height.
     *
     * @param uiContext Activity/Fragment/View [Context] with [Resources] matching the display the UI is currently
     *   rendered on. Don't use application's context!
     */
    fun getBrowserToolbarHeight(uiContext: Context): Int {
        val isTallWindow = uiContext.resources.configuration.screenHeightDp > TALL_SCREEN_HEIGHT_DP
        val isWideWindow = uiContext.resources.configuration.screenWidthDp > WIDE_SCREEN_WIDTH_DP
        val isBottomExpandedOnTallNarrowWindow =
            toolbarPosition == ToolbarPosition.BOTTOM && shouldUseExpandedToolbar && isTallWindow && !isWideWindow
        val dimen =
            if (isBottomExpandedOnTallNarrowWindow) {
                R.dimen.composable_browser_toolbar_height_small
            } else {
                R.dimen.composable_browser_toolbar_height
            }
        return uiContext.pixelSizeFor(dimen)
    }

    /** Indicates if the microsurvey feature is enabled. */
    var microsurveyFeatureEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_microsurvey_feature_enabled),
            default = { FxNimbus.features.microsurveys.value().enabled },
        )

    /**
     * Secret-settings override for the tab reload cover base feature. Defaults to the Nimbus `tab-reload-cover.enabled`
     * value so the toggle initially reflects the Nimbus configuration; once toggled, the pref becomes the source of
     * truth and overrides Nimbus.
     */
    var tabReloadCoverEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_tab_reload_cover_enabled),
            default = { FxNimbus.features.tabReloadCover.value().enabled },
        )

    /**
     * Secret-settings override for the tab reload cover's scroll-aware thumbnail capture. Only takes effect when
     * [tabReloadCoverEnabled] is also true — scroll-aware capture without the cover has no user-visible effect.
     * Defaults to the Nimbus `tab-reload-cover.scroll-aware-capture-enabled` value.
     */
    var tabReloadCoverScrollAwareEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_tab_reload_cover_scroll_aware_enabled),
            default = { FxNimbus.features.tabReloadCover.value().scrollAwareCaptureEnabled },
        )

    /** Nimbus controlled feature flag that indicates if the Listen to Page feature should be enabled */
    var listenToPageFeatureFlagEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_listen_to_page),
            default = { FxNimbus.features.listenToPage.value().enabled },
        )

    /** Nimbus controlled feature flag that indicates if the refactored Listen to Page implementation should be used */
    var listenToPageRefactorEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_listen_to_page_refactor),
            default = { FxNimbus.features.listenToPage.value().refactorEnabled },
        )

    /** Nimbus controlled feature flag that indicates if the weekly privacy notification feature should be enabled. */
    var weeklyPrivacyNotificationFeatureFlagEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_weekly_privacy_notification),
            default = { FxNimbus.features.weeklyPrivacyNotification.value().enabled },
        )

    /**
     * Debug-only switch to force the weekly privacy report notification to show, without needing real
     * tracking-protection data to cross the notification's blocked-tracker threshold.
     */
    var debugForceWeeklyPrivacyReportNotification by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_debug_force_weekly_privacy_report_notification),
            default = false,
        )

    var aiControlsFeatureFlagEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_ai_controls),
            default = true,
        )

    /** Feature flag that indicates if the Import Bookmarks feature is enabled. */
    var importBookmarksFeatureFlagEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_import_bookmarks),
            default = { FxNimbus.features.importBookmarks.value().enabled },
        )

    /**
     * Persists IPProtection state set through Secret Settings.
     *
     * `true` makes the IPProtection UI elements visible across the app, while `false` hides them.
     */
    var overrideIPProtectionEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_ip_protection),
            default = false,
        )

    /** Whether IPProtection uses GPI (Google Play Integrity) while signed out. */
    var ipProtectionUseGpi by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_ip_protection_use_gpi),
            default = { FxNimbus.features.ipProtection.value().useGpiWhenSignedOut },
        )

    /** Indicates if the user has already toggled the VPN on. */
    var hasAlreadyUsedVpn by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_has_used_ip_protection),
            default = false,
        )

    /**
     * Indicates if the IPProtection onboarding bottom sheet has been already shown to the user.
     *
     * `true` makes the IPProtection bottom sheet appear, while `false` ensures the user does not see the bottom sheet
     * again. This is only shown to the user once and if they dismiss it in anyway (e.g. tap on "Not now" or "Get
     * started") then they will never see it again.
     */
    var hasShownIPProtectionPrompt by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_has_shown_ip_protection_prompt),
            default = false,
        )

    /**
     * The reset time of the most recent VPN allowance cycle for which the data limit notice was shown, or `null` if
     * none has been shown yet. The notice occurs at most one time per cycle.
     */
    var ipProtectionLastDataLimitNoticeCycleResetTime: String?
        get() = preferences.getString(lastDataLimitNoticeCycleResetTimeKey, null)
        set(value) = preferences.edit { putString(lastDataLimitNoticeCycleResetTimeKey, value) }

    private val lastDataLimitNoticeCycleResetTimeKey =
        appContext.getPreferenceKey(R.string.pref_key_ip_protection_last_data_limit_notice_cycle_reset_time)

    /** The reset time of the most recently observed metered VPN usage cycle. */
    var ipProtectionLastUsageCycleResetTime: String?
        get() = preferences.getString(lastUsageCycleResetTimeKey, null)
        set(value) = preferences.edit { putString(lastUsageCycleResetTimeKey, value) }

    private val lastUsageCycleResetTimeKey =
        appContext.getPreferenceKey(R.string.pref_key_ip_protection_last_usage_cycle_reset_time)

    var ipProtectionUsageQuotaResetPromptPending: Boolean
        get() = preferences.getBoolean(usageQuotaResetPromptPendingKey, false)
        set(value) = preferences.edit { putBoolean(usageQuotaResetPromptPendingKey, value) }

    private val usageQuotaResetPromptPendingKey =
        appContext.getPreferenceKey(R.string.pref_key_ip_protection_usage_quota_reset_prompt_pending)

    /** Indicates if the IPProtection onboarding bottom sheet feature variable is enabled via Nimbus. */
    val shouldShowIPProtectionOnboardingBottomSheet: Boolean
        get() = FxNimbus.features.ipProtection.value().showOnboardingBottomSheet

    /**
     * Indicates if the IPProtection feature is available for the user.
     *
     * The flag is backed by a Nimbus `ip-protection` feature, with an option to override it through secret settings.
     */
    val isIPProtectionAvailable: Boolean
        get() = FxNimbus.features.ipProtection.value().enabled || overrideIPProtectionEnabled

    /**
     * Tracks how many times the summarize menu item has been shown. Used to control highlight/badge visibility for
     * feature discovery.
     */
    val shakeToSummarizeMenuItemExposureCount =
        counterPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_summarize_highlight_menu_item_exposure_count),
            maxCount = 2,
        )

    /**
     * Tracks how many times the user has interacted with the more menu item. Used to control highlight/badge visibility
     * for feature discovery.
     */
    val shakeToSummarizeMoreMenuItemInteractionCount =
        counterPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_summarize_highlight_more_item_interaction_count),
            maxCount = 1,
        )

    /**
     * Tracks how many times the user has interacted with the toolbar menu entry point. Used to control highlight/badge
     * visibility for feature discovery.
     */
    val shakeToSummarizeToolbarInteractionCount =
        counterPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_summarize_highlight_toolbar_interaction_count),
            maxCount = 1,
        )

    /** Tracks if the user has been shown the shake to summarize toolbar CFR */
    var shakeToSummarizeToolbarCfrShown by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_summarize_toolbar_cfr_shown),
            default = false,
        )

    /** Last time the Set as default Browser prompt has been displayed to the user. */
    var lastSetAsDefaultPromptShownTimeInMillis by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_last_set_as_default_prompt_shown_time),
            default = 0L,
        )

    /** Records the current time as the last time the Set as default Browser prompt was shown. */
    fun recordSetAsDefaultPromptShownTime() {
        lastSetAsDefaultPromptShownTimeInMillis = currentTimeMillis()
    }

    /** Number of times the Set as default Browser prompt has been displayed to the user. */
    var numberOfSetAsDefaultPromptShownTimes by
        intPreference(
            appContext.getPreferenceKey(R.string.pref_key_number_of_set_as_default_prompt_shown_times),
            default = 0,
        )

    /** Indicates if the Set as default Browser prompt was displayed while onboarding. */
    var promptToSetAsDefaultBrowserDisplayedInOnboarding by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_app_is_onboarding_set_as_default_displayed),
            default = false,
        )

    /** Number of app cold starts between Set as default Browser prompts. */
    var coldStartsBetweenSetAsDefaultPrompts by
        intPreference(
            appContext.getPreferenceKey(R.string.pref_key_app_cold_start_count),
            default = 0,
        )

    /** Feature flag to enable or disable Import Passwords feature through Secret Setting */
    var overrideImportPasswordsEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_import_passwords),
            default = false,
        )

    /**
     * Indicates if the Import Passwords feature is available for the user.
     *
     * The flag is backed by a nimbus flag, with an option to override it through secret settings.
     */
    val isImportPasswordsAvailable: Boolean
        get() = FxNimbus.features.importPasswords.value().enabled || overrideImportPasswordsEnabled

    /** Feature flag that indicates if the "Check Archived Version" button is shown on eligible error pages. */
    var isWaybackMachineEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_wayback_machine),
            default = { FxNimbus.features.waybackMachine.value().enabled },
        )

    /** Indicates if the Set as default Browser prompt should be displayed to the user. */
    fun shouldShowSetAsDefaultPrompt(
        nimbusFeature: DefaultBrowserPrompt = FxNimbus.features.defaultBrowserPrompt.value()
    ): Boolean {
        if (!nimbusFeature.enabled) return false

        if (continuousOnboardingFeatureEnabled && !continuousOnboardingCompleted) return false

        val now = currentTimeMillis()

        val daysOk =
            nimbusFeature.daysBetweenPrompts?.let { intervalDays ->
                (now - lastSetAsDefaultPromptShownTimeInMillis) > intervalDays * ONE_DAY_MS
            } ?: true

        val maxOk =
            nimbusFeature.maxPromptsShown?.let { max ->
                numberOfSetAsDefaultPromptShownTimes < max
            } ?: true

        val coldStartsOk =
            nimbusFeature.coldStartsBetweenPrompts?.let { minColdStarts ->
                coldStartsBetweenSetAsDefaultPrompts >= minColdStarts
            } ?: true

        return daysOk && maxOk && coldStartsOk
    }

    /**
     * Updates the relevant settings when the "Set as Default Browser" prompt is shown.
     *
     * This method increments the count of how many times the prompt has been shown, records the current time as the
     * last time the prompt was shown, and resets the counter for the number of cold starts between prompts.
     */
    fun setAsDefaultPromptCalled() {
        numberOfSetAsDefaultPromptShownTimes += 1
        recordSetAsDefaultPromptShownTime()
        coldStartsBetweenSetAsDefaultPrompts = 0
    }

    /**
     * A timestamp indicating the end of a deferral period, initiated when users deny submitted a crash, during which we
     * avoid showing the unsubmitted crash dialog.
     */
    var crashReportDeferredUntil by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_crash_reporting_deferred_until),
            default = 0,
        )

    /**
     * A timestamp (in milliseconds) representing the earliest cutoff date for fetching crashes from the database.
     * Crashes that occurred before this timestamp are ignored, ensuring the unsubmitted crash dialog is not displayed
     * for older crashes.
     */
    var crashReportCutoffDate by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_crash_reporting_cutoff_date),
            default = 0,
        )

    /** Do not show crash pull dialog before this date. cf browser.crashReports.dontShowBefore on desktop */
    var crashPullDontShowBefore by
        longPreference(
            appContext.getPreferenceKey(R.string.pref_key_crash_pull_dont_show_before),
            default = 0,
        )

    var bookmarkListSortOrder by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_bookmark_list_sort_order),
            default = "",
        )

    var lastSavedInFolderGuid by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_last_folder_saved_in),
            default = "",
        )

    var loginsListSortOrder by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_logins_list_sort_order),
            default = "",
        )

    /** Indicates whether or not we should use the new compose autofill settings UI */
    var enableComposeAutofillSettings by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_compose_autofill_settings),
            default = false,
        )

    /** Indicates whether or not to show the entry point for the DNS over HTTPS settings */
    val showDohEntryPoint by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_doh_settings_enabled),
            default = { FxNimbus.features.doh.value().showUi },
        )

    /**
     * Stores the current DoH mode as an integer preference.
     * - 0: Default mode
     * - 2: Increased protection
     * - 3: Maximum protection
     * - 5: DoH is disabled
     */
    private var trrMode by
        intPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_doh_settings_mode),
            default = DOH_SETTINGS_DEFAULT,
        )

    /**
     * Stores the URI of the custom DoH provider selected by the user. Defaults to an empty string if no provider is
     * set.
     */
    var dohProviderUrl by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_doh_provider_uri),
            default = "",
        )

    /**
     * Stores the URI of the default DoH provider. Bug 1946867 - Currently "hardcoded" to
     * "https://mozilla.cloudflare-dns.com/dns-query"
     */
    val dohDefaultProviderUrl by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_doh_default_provider_uri),
            default = CLOUDFLARE_URI,
        )

    /** Stores a set of domains that are excluded from using DNS over HTTPS. */
    var dohExceptionsList by
        stringSetPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_doh_exceptions_list_string),
            default = emptySet(),
        )

    /** Retrieves the current DohSettingsMode based on trrMode */
    fun getDohSettingsMode(): Engine.DohSettingsMode {
        return when (trrMode) {
            DOH_SETTINGS_DEFAULT -> Engine.DohSettingsMode.DEFAULT
            DOH_SETTINGS_INCREASED -> Engine.DohSettingsMode.INCREASED
            DOH_SETTINGS_MAX -> Engine.DohSettingsMode.MAX
            DOH_SETTINGS_OFF -> Engine.DohSettingsMode.OFF
            else -> Engine.DohSettingsMode.DEFAULT
        }
    }

    /** Updates trrMode by converting the given DohSettingsMode */
    fun setDohSettingsMode(mode: Engine.DohSettingsMode) {
        trrMode =
            when (mode) {
                Engine.DohSettingsMode.DEFAULT -> DOH_SETTINGS_DEFAULT
                Engine.DohSettingsMode.INCREASED -> DOH_SETTINGS_INCREASED
                Engine.DohSettingsMode.MAX -> DOH_SETTINGS_MAX
                Engine.DohSettingsMode.OFF -> DOH_SETTINGS_OFF
            }
    }

    /** Indicates if the user has completed the setup step for choosing the toolbar location */
    var hasCompletedSetupStepToolbar by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_setup_step_toolbar),
            default = false,
        )

    /** Indicates if the user has completed the setup step for choosing the theme */
    var hasCompletedSetupStepTheme by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_setup_step_theme),
            default = false,
        )

    /** Indicates if the user has completed the setup step for exploring extensions */
    var hasCompletedSetupStepExtensions by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_setup_step_extensions),
            default = false,
        )

    /** Indicates if the user has completed the setup step for installing the search widget. */
    var hasCompletedSetupStepInstallSearchWidget by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_setup_step_install_search_widget),
            default = false,
        )

    /** Indicates if this is the default browser. */
    var isDefaultBrowser by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_default_browser),
            default = false,
        )

    /** The value of [isDefaultBrowser], and every change of it. */
    val isDefaultBrowserFlow: Flow<Boolean> = callbackFlow {
        val key = appContext.getPreferenceKey(R.string.pref_key_default_browser)
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, changedKey ->
            if (changedKey == null || changedKey == key) {
                trySend(isDefaultBrowser)
            }
        }
        preferences.registerOnSharedPreferenceChangeListener(listener)
        send(isDefaultBrowser)
        awaitClose { preferences.unregisterOnSharedPreferenceChangeListener(listener) }
    }
        .distinctUntilChanged()

    /** Indicates if the sponsored tiles are suppressed. */
    var suppressSponsoredTopSitesEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_suppress_sponsored_tiles),
            default = { FxNimbus.features.suppressSponsoredTopSites.value().enabled },
        )

    /** Indicates whether or not to show the checklist feature. */
    var showSetupChecklist by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_setup_checklist_complete),
            default = {
                FxNimbus.features.setupChecklist.value().enabled &&
                    canShowAddSearchWidgetPrompt(AppWidgetManager.getInstance(appContext))
            },
        )

    /** Distribution ID that represents if the app was installed via a distribution deal */
    var distributionId by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_distribution_id),
            default = "",
        )

    /** Whether the Tab Manager opening animation is enabled. */
    var tabManagerOpeningAnimationEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_tab_manager_opening_animation),
            default = { DefaultTabManagementFeatureHelper.openingAnimationEnabled },
        )

    /** Whether drag and drop is enabled for the Tab Groups feature. */
    var tabGroupsDragAndDropEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_tab_groups_drag_and_drop),
            default = { DefaultTabManagementFeatureHelper.tabGroupsDragAndDropEnabled },
        )

    /** Control whether reorder happens live during a drag and drop action for Tab Groups. */
    var tabGroupsLiveReorderEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_tab_groups_live_reorder),
            default = { DefaultTabManagementFeatureHelper.tabGroupsLiveReorderEnabled },
        )

    /** Whether onboarding is enabled for the Tab Groups feature. */
    var tabGroupsOnboardingEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_tab_groups_onboarding),
            default = { DefaultTabManagementFeatureHelper.tabGroupsOnboardingEnabled },
        )

    /** Whether the Tab Groups strip is shown while the active tab is in a group. */
    var tabGroupsStripEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_tab_groups_strip),
            default = { DefaultTabManagementFeatureHelper.tabGroupsStripEnabled },
        )

    /** Whether the Tab Groups strip should be shown: its feature is enabled and the tab strip is not shown. */
    val shouldShowTabGroupsStrip: Boolean
        get() = tabGroupsStripEnabled && !isTabStripEnabled

    /** Whether the Tab Groups feature is visible in the browser menu. */
    var showTabGroupsInMenu by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_show_tab_groups_in_menu),
            default = { DefaultTabManagementFeatureHelper.showTabGroupsInMenu },
        )

    /** [showTabGroupsInMenu], emitting its current value and then every change. */
    val showTabGroupsInMenuFlow: Flow<Boolean> = callbackFlow {
        val key = appContext.getPreferenceKey(R.string.pref_key_show_tab_groups_in_menu)
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, changedKey ->
            if (changedKey == null || changedKey == key) {
                trySend(showTabGroupsInMenu)
            }
        }
        preferences.registerOnSharedPreferenceChangeListener(listener)
        send(showTabGroupsInMenu)
        awaitClose { preferences.unregisterOnSharedPreferenceChangeListener(listener) }
    }
        .distinctUntilChanged()

    /** Whether the Native Share Sheet feature is enabled. */
    var nativeShareSheetEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_native_share_sheet),
            default = true,
        )

    var googleLensIntegrationEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_google_lens_integration),
            default = { FxNimbus.features.googleLensIntegration.value().enabled },
        )

    /**
     * User preference (local only) controlling whether the Google Lens integration is active when
     * [googleLensIntegrationEnabled] is on. When false, the toolbar offers the QR scanner instead of Google Lens and
     * the "Open with Google Lens" image context menu entry is hidden.
     */
    var googleLensIntegrationUserEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_google_lens_integration_user_enabled),
            default = true,
        )

    /**
     * Whether the user has acknowledged the Google Lens first-run bottom sheet by tapping "Try it now". Set only on
     * that action, so declining re-shows the sheet on the next tap.
     */
    var hasAcceptedGoogleLensFirstRun by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_has_accepted_google_lens_first_run),
            default = false,
        )

    private var lensCameraLastModeName by
        stringPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_lens_camera_last_mode),
            default = CameraMode.LENS.name,
        )

    /**
     * The [CameraMode] the user last selected on the Google Lens camera screen. The camera screen opens in this mode
     * and the address bar shows the matching icon.
     */
    var lensCameraLastMode: CameraMode
        get() = CameraMode.fromNameOrNull(lensCameraLastModeName) ?: CameraMode.LENS
        set(value) {
            lensCameraLastModeName = value.name
        }

    /** Whether the voice search entry point is shown in the display-mode browser toolbar. */
    var showVoiceSearchInDisplayToolbar by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_show_voice_search_in_display_toolbar),
            default = { FxNimbus.features.voiceSearchInDisplayMode.value().enabled },
        )

    /** Whether the current URL should be shown separate from the addressbar when tapped. */
    var showAddressBarInFocusMode by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_toolbar_focus_mode),
            default = { FxNimbus.features.addressbarFocusMode.value().enabled },
        )

    /** Whether customizing the sections of the browser menu and their items is allowed. */
    val isMenuCustomizationScreenEnabled: Boolean
        get() = FxNimbus.features.customizableMenu.value().enabled

    /** Indicates whether the app should automatically clean up downloaded files. */
    fun shouldCleanUpDownloadsAutomatically(): Boolean {
        val sharedPreferences = PreferenceManager.getDefaultSharedPreferences(appContext)
        val cleanupPreferenceKey = appContext.getString(R.string.pref_key_downloads_clean_up_files_automatically)
        return sharedPreferences.getBoolean(cleanupPreferenceKey, false)
    }

    var downloadsDefaultLocation by
        stringPreference(
            appContext.getPreferenceKey(R.string.pref_key_downloads_default_location),
            default = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS).path,
        )

    /** Whether WebCompat Reporter enhancements is enabled. */
    var webCompatReporterEnhancementsEnabled by
        booleanPreference(
            appContext.getPreferenceKey(R.string.pref_key_webcompat_reporter_enhancements),
            default = { FxNimbus.features.webcompatReporterEnhancements.value().enabled },
        )

    /**
     * Feature flag that indicates if the uninstall survey shortcut feature is enabled. It checks if the feature is
     * activated via the remote Nimbus experiment OR forced via Secret Settings.
     */
    var uninstallSurveyFeatureFlagEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_uninstall_survey),
            default = { FxNimbus.features.uninstallSurvey.value().enabled },
        )

    /** Indicates if trending and recent searches are shown on the Homepage Search. */
    var enableHomepageTrendingRecentSearch by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_homepage_trending_recent_search),
            default = { FxNimbus.features.homepageTrendingRecentSearch.value().enabled },
        )

    /**
     * Indicates if the Android PDF tools are enabled for the PDF viewer.
     *
     * When no experiment sets this value, it should follow the same build default as pdfjs.enableAndroidEditing.
     */
    val enablePdfTools: Boolean
        get() = FxNimbus.features.pdfViewer.value().enablePdfSignatures ?: Config.channel.isNightlyOrDebug

    var accountSettingsNewUi by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_account_settings_new_ui),
            default = { FxNimbus.features.accountSyncDecoupleM1.value().enabled },
        )

    /** Whether or not accounts & sync decoupling is enabled */
    var syncDecouplingEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_sync_decoupling),
            default = { FxNimbus.features.accountSyncDecouple.value().enabled },
        )

    /** Whether or not to show the Wrexham Widget onboarding. */
    var shouldShowWrexhamWidgetOnboarding by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_should_show_wrexham_onboarding),
            default = { isWrexhamWidgetDefaultOn },
        )

    /**
     * Whether per-device sync semantics are enabled. Once enabled, by Nimbus or the secret setting, they stay enabled,
     * as going back could change the sync choices of other devices on the account, so setting `false` is ignored.
     */
    var syncPerDeviceEnabled: Boolean
        get() {
            if (!syncPerDeviceStored && FxNimbus.features.accountSyncPerDevice.value().enabled) {
                syncPerDeviceStored = true
            }
            return syncPerDeviceStored
        }
        set(value) {
            if (value) {
                syncPerDeviceStored = true
            }
        }

    private var syncPerDeviceStored by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_sync_per_device_enabled),
            default = false,
        )

    /**
     * Whether the notice explaining per-device Sync choices can be shown in Sync settings. Callers must also check that
     * per-device Sync ([syncPerDeviceEnabled]) is enabled.
     */
    var perDeviceSyncNoticeEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_per_device_sync_notice),
            default = { FxNimbus.features.accountSyncPerDevice.value().perDeviceNoticeEnabled },
        )

    /** Whether the per-device Sync notice should be shown, until the user dismisses it. */
    var shouldShowPerDeviceSyncNotice by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_show_per_device_sync_notice),
            default = true,
        )

    /**
     * Feature flag that indicates if the Trust Panel shows the certificate details of the current website, with the EU
     * trust mark for websites that present a QWAC. The flag is backed by a Nimbus flag, with an option to override it
     * through secret settings.
     */
    var isQwacUiEnabled by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_enable_qwac_ui),
            default = { FxNimbus.features.qwacUi.value().enabled },
        )

    private var powerSavingModeAllowedPreference by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_power_saving_mode_allowed),
            default = { FxNimbus.features.powerSavingMode.value().enabled },
        )

    /**
     * Indicates if the user is allowed to use Power Saving Mode. Turning this off also turns off both
     * [powerSavingModeAutoEnabled] and [powerSavingModeManuallyEnabled].
     */
    var powerSavingModeAllowed: Boolean
        get() = powerSavingModeAllowedPreference
        set(value) {
            powerSavingModeAllowedPreference = value
            if (!value) {
                powerSavingModeAutoPreference = false
                powerSavingModeManuallyPreference = false
            }
        }

    private var powerSavingModeAutoPreference by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_power_saving_mode_auto_enabled),
            default = false,
        )

    private var powerSavingModeManuallyPreference by
        booleanPreference(
            key = appContext.getPreferenceKey(R.string.pref_key_power_saving_mode_manually_enabled),
            default = false,
        )

    /**
     * Indicates if Power Saving Mode should turn on automatically whenever the OS reports that power save (battery
     * saver) mode is active. Mutually exclusive with [powerSavingModeManuallyEnabled], which is turned off whenever
     * this is turned on.
     */
    var powerSavingModeAutoEnabled: Boolean
        get() = powerSavingModeAutoPreference
        set(value) {
            powerSavingModeAutoPreference = value
            if (value) {
                powerSavingModeManuallyPreference = false
            }
        }

    /**
     * Indicates if Power Saving Mode is enabled manually, regardless of the OS power save (battery saver) mode.
     * Mutually exclusive with [powerSavingModeAutoEnabled], which is turned off whenever this is turned on.
     */
    var powerSavingModeManuallyEnabled: Boolean
        get() = powerSavingModeManuallyPreference
        set(value) {
            powerSavingModeManuallyPreference = value
            if (value) {
                powerSavingModeAutoPreference = false
            }
        }
}
