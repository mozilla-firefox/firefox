/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.browser

import android.content.Context
import android.util.AttributeSet
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.AbstractComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import kotlin.math.min
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import mozilla.components.browser.state.search.SearchEngine
import mozilla.components.browser.state.selector.getNormalOrPrivateTabs
import mozilla.components.browser.state.selector.selectedTab
import mozilla.components.browser.state.state.TabSessionState
import mozilla.components.browser.state.state.selectedOrDefaultSearchEngine
import mozilla.components.browser.toolbar.R as toolbarR
import mozilla.components.compose.browser.toolbar.BrowserToolbar
import mozilla.components.compose.browser.toolbar.NavigationBar
import mozilla.components.compose.browser.toolbar.concept.Action
import mozilla.components.compose.browser.toolbar.concept.Action.ActionButton
import mozilla.components.compose.browser.toolbar.concept.Action.ActionButtonRes
import mozilla.components.compose.browser.toolbar.concept.Action.TabCounterAction
import mozilla.components.compose.browser.toolbar.concept.PageOrigin
import mozilla.components.compose.browser.toolbar.store.BrowserDisplayToolbarAction
import mozilla.components.compose.browser.toolbar.store.BrowserDisplayToolbarAction.PageOriginUpdated
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarAction
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarInteraction.BrowserToolbarEvent
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarStore
import mozilla.components.compose.browser.toolbar.store.ToolbarGravity
import mozilla.components.concept.base.images.ImageLoadRequest
import mozilla.components.concept.engine.utils.ABOUT_HOME_URL
import mozilla.components.feature.summarize.R as summariesR
import mozilla.components.lib.state.ext.observeAsComposableState
import mozilla.components.support.ktx.android.view.toScope
import mozilla.components.support.ktx.kotlin.applyRegistrableDomainSpan
import mozilla.components.support.ktx.kotlin.isContentUrl
import mozilla.components.support.ktx.util.UrlStringUtils
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.browser.browsingmode.BrowsingMode.Normal
import org.mozilla.fenix.browser.browsingmode.BrowsingMode.Private
import org.mozilla.fenix.components.menu.configuration.BrowserMenuConfiguration
import org.mozilla.fenix.components.menu.customizedSectionsInfoIfEnabled
import org.mozilla.fenix.components.menu.isMenuHighlightCustomizationRead
import org.mozilla.fenix.components.toolbar.ToolbarPosition
import org.mozilla.fenix.components.toolbar.gestures.ToolbarHorizontalGesturesHandler
import org.mozilla.fenix.compose.ThumbnailImage
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.ext.isTallWindow
import org.mozilla.fenix.ext.isWideWindow
import org.mozilla.fenix.home.toolbar.BrowserSimpleToolbar
import org.mozilla.fenix.nimbus.FxNimbus
import org.mozilla.fenix.search.BrowserToolbarSearchMiddleware
import org.mozilla.fenix.settings.ShortcutType
import org.mozilla.fenix.theme.FirefoxTheme
import org.mozilla.fenix.translations.TranslationsEnabledSettings

/**
 * A 'dummy' view of a tab used by [ToolbarHorizontalGesturesHandler] to support switching tabs by swiping the address
 * bar.
 *
 * The view is responsible for showing the preview and a dummy toolbar of the inactive tab during swiping.
 */
class TabPreview
@JvmOverloads
constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyle: Int = 0,
) : AbstractComposeView(context, attrs, defStyle) {
    private val appStore = context.components.appStore
    private val browserStore = context.components.core.store
    private val summarizationFeatureSettings = context.components.core.summarizeFeatureSettings
    private val translationsFeatureSettings = TranslationsEnabledSettings.dataStore(context)

    private val browserToolbarStore: BrowserToolbarStore by
        lazy(LazyThreadSafetyMode.NONE) {
            BrowserToolbarStore()
        }

    private enum class ToolbarAction {
        NewTab,
        Back,
        Forward,
        RefreshOrStop,
        Menu,
        TabCounter,
        SiteInfo,
        Bookmark,
        EditBookmark,
        Share,
        Translate,
        Homepage,
        Summarize,
    }

    /**
     * The tab and toolbar settings captured for a single preview. Identity equality makes a repeated preview of the
     * same tab reload its thumbnail.
     */
    private class PreviewState(
        val tab: TabSessionState,
        val toolbarPosition: ToolbarPosition,
        val isHomepageSearchBarEnabled: Boolean,
        val shouldUseBottomToolbar: Boolean,
    )

    private var state by mutableStateOf<PreviewState?>(null)

    private data class ToolbarActionConfig(
        val action: ToolbarAction,
        val isVisible: () -> Boolean = { true },
    )

    @Suppress("LongMethod", "CyclomaticComplexMethod", "CognitiveComplexMethod")
    private fun buildAction(
        toolbarAction: ToolbarAction,
        tab: TabSessionState?,
    ): Action {
        val tabsCount = currentOpenedTabsCount
        val isPrivateMode = context.components.appStore.state.mode.isPrivate

        return when (toolbarAction) {
            ToolbarAction.NewTab ->
                ActionButtonRes(
                    drawableResId = iconsR.drawable.mozac_ic_plus_24,
                    contentDescription =
                        if (isPrivateMode) {
                            R.string.home_screen_shortcut_open_new_private_tab_2
                        } else {
                            R.string.home_screen_shortcut_open_new_tab_2
                        },
                    onClick = object : BrowserToolbarEvent {},
                )

            ToolbarAction.Back ->
                ActionButtonRes(
                    drawableResId = iconsR.drawable.mozac_ic_back_24,
                    contentDescription = R.string.browser_menu_back,
                    state =
                        if (tab?.content?.canGoBack == true) {
                            ActionButton.State.DEFAULT
                        } else {
                            ActionButton.State.DISABLED
                        },
                    onClick = object : BrowserToolbarEvent {},
                )

            ToolbarAction.Forward ->
                ActionButtonRes(
                    drawableResId = iconsR.drawable.mozac_ic_forward_24,
                    contentDescription = R.string.browser_menu_forward,
                    state =
                        if (tab?.content?.canGoForward == true) {
                            ActionButton.State.DEFAULT
                        } else {
                            ActionButton.State.DISABLED
                        },
                    onClick = object : BrowserToolbarEvent {},
                )

            ToolbarAction.RefreshOrStop ->
                ActionButtonRes(
                    drawableResId = iconsR.drawable.mozac_ic_arrow_clockwise_24,
                    contentDescription = R.string.browser_menu_refresh,
                    onClick = object : BrowserToolbarEvent {},
                )

            ToolbarAction.Menu ->
                ActionButtonRes(
                    drawableResId = iconsR.drawable.mozac_ic_more_vertical_round_24,
                    contentDescription = R.string.content_description_menu,
                    highlighted =
                        context.components.menuCustomizationRepository.isMenuHighlightCustomizationRead(
                            context.components.settings.isMenuCustomizationScreenEnabled
                        ) &&
                            BrowserMenuConfiguration.hasNotificationToShow(
                                context.components.appStore.state.supportedMenuNotifications,
                                context.components.menuCustomizationRepository.customizedMenuInfo.value,
                                context.components.menuCustomizationRepository.customizedSectionsInfoIfEnabled(
                                    context.components.settings.isMenuCustomizationScreenEnabled
                                ),
                            ),
                    onClick = object : BrowserToolbarEvent {},
                )

            ToolbarAction.TabCounter -> {
                TabCounterAction(
                    count = tabsCount,
                    contentDescription = "",
                    showPrivacyMask = isPrivateMode,
                    onClick = object : BrowserToolbarEvent {},
                )
            }

            ToolbarAction.Bookmark -> {
                ActionButtonRes(
                    drawableResId = iconsR.drawable.mozac_ic_bookmark_24,
                    contentDescription = R.string.browser_menu_bookmark_this_page_2,
                    onClick = object : BrowserToolbarEvent {},
                )
            }

            ToolbarAction.EditBookmark -> {
                ActionButtonRes(
                    drawableResId = iconsR.drawable.mozac_ic_bookmark_fill_24,
                    contentDescription = R.string.browser_menu_edit_bookmark,
                    onClick = object : BrowserToolbarEvent {},
                    state = ActionButton.State.ACTIVE,
                )
            }

            ToolbarAction.Share ->
                ActionButtonRes(
                    drawableResId = iconsR.drawable.mozac_ic_share_android_24,
                    contentDescription = R.string.browser_menu_share,
                    onClick = object : BrowserToolbarEvent {},
                )

            ToolbarAction.SiteInfo -> {
                val highlight =
                    (tab?.content?.permissionHighlights?.permissionsChanged == true) ||
                        (tab?.trackingProtection?.ignoredOnTrackingProtection == true)

                if (tab?.content?.url?.isContentUrl() == true) {
                    ActionButtonRes(
                        drawableResId = iconsR.drawable.mozac_ic_page_portrait_24,
                        contentDescription = toolbarR.string.mozac_browser_toolbar_content_description_site_info,
                        highlighted = highlight,
                        onClick = object : BrowserToolbarEvent {},
                    )
                } else if (tab?.content?.securityInfo?.isSecure != true) {
                    ActionButtonRes(
                        drawableResId = iconsR.drawable.mozac_ic_shield_slash_24,
                        contentDescription = toolbarR.string.mozac_browser_toolbar_content_description_site_info,
                        highlighted = highlight,
                        onClick = object : BrowserToolbarEvent {},
                    )
                } else if (tab.trackingProtection.enabled && !tab.trackingProtection.ignoredOnTrackingProtection) {
                    ActionButtonRes(
                        drawableResId = iconsR.drawable.mozac_ic_shield_checkmark_24,
                        contentDescription = toolbarR.string.mozac_browser_toolbar_content_description_site_info,
                        highlighted = highlight,
                        onClick = object : BrowserToolbarEvent {},
                    )
                } else {
                    ActionButtonRes(
                        drawableResId = iconsR.drawable.mozac_ic_shield_cross_24,
                        contentDescription = toolbarR.string.mozac_browser_toolbar_content_description_site_info,
                        highlighted = highlight,
                        onClick = object : BrowserToolbarEvent {},
                    )
                }
            }

            ToolbarAction.Translate ->
                ActionButtonRes(
                    drawableResId = iconsR.drawable.mozac_ic_translate_24,
                    contentDescription = R.string.browser_toolbar_translate,
                    state =
                        if (tab?.translationsState?.isTranslated == true) {
                            ActionButton.State.ACTIVE
                        } else {
                            ActionButton.State.DEFAULT
                        },
                    onClick = object : BrowserToolbarEvent {},
                )

            ToolbarAction.Homepage ->
                ActionButtonRes(
                    drawableResId = iconsR.drawable.mozac_ic_home_24,
                    contentDescription = R.string.browser_menu_homepage,
                    onClick = object : BrowserToolbarEvent {},
                )

            ToolbarAction.Summarize ->
                ActionButtonRes(
                    drawableResId = iconsR.drawable.mozac_ic_lightning_24,
                    contentDescription = summariesR.string.mozac_summarize_settings_summarize_pages,
                    state =
                        when (appStore.state.mode) {
                            Normal -> ActionButton.State.DEFAULT
                            Private -> ActionButton.State.DISABLED
                        },
                    onClick = object : BrowserToolbarEvent {},
                )
        }
    }

    private fun buildSearchEngineSelector(selectedSearchEngine: SearchEngine?): List<Action> {
        return listOfNotNull(
            BrowserToolbarSearchMiddleware.buildSearchSelector(
                selectedSearchEngine = selectedSearchEngine,
                searchEngineShortcuts = emptyList(),
                resources = context.resources,
            )
        )
    }

    init {
        setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)
    }

    @Composable
    override fun Content() {
        val state = state ?: return

        FirefoxTheme {
            TabPreviewContent(state = state)
        }
    }

    @Composable
    private fun TabPreviewContent(state: PreviewState) {
        val isToolbarAtTop = state.toolbarPosition == ToolbarPosition.TOP

        BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
            val thumbnailSize = min(constraints.maxWidth, constraints.maxHeight)

            Column(modifier = Modifier.fillMaxSize()) {
                if (isToolbarAtTop) {
                    TopToolbar(isHomepageSearchBarEnabled = state.isHomepageSearchBarEnabled)
                }

                Box(
                    modifier =
                        Modifier.fillMaxWidth().weight(1f).background(MaterialTheme.colorScheme.surfaceContainerHighest)
                ) {
                    key(state) {
                        ThumbnailImage(
                            request = ImageLoadRequest(state.tab.id, thumbnailSize, state.tab.content.private),
                            modifier = Modifier.fillMaxSize(),
                            contentScale = ContentScale.FillWidth,
                            alignment = Alignment.TopCenter,
                            fallbackContent = {},
                        )
                    }
                }
            }

            BottomToolbar(
                showBrowserToolbar = !isToolbarAtTop,
                shouldUseBottomToolbar = state.shouldUseBottomToolbar,
                modifier = Modifier.align(Alignment.BottomCenter),
            )
        }
    }

    @Composable
    private fun TopToolbar(isHomepageSearchBarEnabled: Boolean) {
        if (isHomepageSearchBarEnabled) {
            BrowserSimpleToolbar(store = browserToolbarStore, appStore = appStore)
        } else {
            BrowserToolbar(store = browserToolbarStore)
        }
    }

    @Composable
    private fun BottomToolbar(
        showBrowserToolbar: Boolean,
        shouldUseBottomToolbar: Boolean,
        modifier: Modifier = Modifier,
    ) {
        val navigationActions by browserToolbarStore.observeAsComposableState { it.displayState.navigationActions }

        Column(modifier = modifier) {
            if (showBrowserToolbar) {
                BrowserToolbar(store = browserToolbarStore)
            }

            if (navigationActions.isNotEmpty()) {
                val toolbarGravity = if (shouldUseBottomToolbar) ToolbarGravity.Bottom else ToolbarGravity.Top
                NavigationBar(
                    actions = navigationActions,
                    toolbarGravity = toolbarGravity,
                    showDivider = toolbarGravity == ToolbarGravity.Top,
                    onInteraction = {},
                )
            }
        }
    }

    private fun ToolbarPosition.toGravity(): ToolbarGravity =
        when (this) {
            ToolbarPosition.TOP -> ToolbarGravity.Top
            ToolbarPosition.BOTTOM -> ToolbarGravity.Bottom
        }

    private fun BrowserToolbarStore.dispatchAll(vararg actions: BrowserToolbarAction) {
        actions.forEach { browserToolbarStore.dispatch(it) }
    }

    /** Load a preview for a thumbnail. */
    fun loadDestinationPreview(destination: TabSessionState) {
        val prefs = context.components.settings
        val isHome = destination.content.url == ABOUT_HOME_URL
        val topToolbar = prefs.toolbarPosition == ToolbarPosition.TOP
        val homeSearchEnabled = prefs.enableHomepageSearchBar

        state =
            PreviewState(
                tab = destination,
                toolbarPosition = prefs.toolbarPosition,
                isHomepageSearchBarEnabled = homeSearchEnabled,
                shouldUseBottomToolbar = prefs.shouldUseBottomToolbar,
            )

        toScope().launch {
            browserToolbarStore.dispatch(BrowserToolbarAction.ToolbarGravityUpdated(prefs.toolbarPosition.toGravity()))

            when {
                isHome && topToolbar && homeSearchEnabled -> dispatchHomeSearchBarActions(destination)
                isHome -> dispatchHomeActions(destination)
                else -> dispatchWebPageActions(destination)
            }
        }
    }

    private suspend fun dispatchHomeSearchBarActions(destination: TabSessionState) {
        browserToolbarStore.dispatchAll(
            BrowserDisplayToolbarAction.NavigationActionsUpdated(buildNavigationActions(destination))
        )
    }

    private suspend fun dispatchHomeActions(destination: TabSessionState) {
        val selectedEngine = context.components.core.store.state.search.selectedOrDefaultSearchEngine

        browserToolbarStore.dispatchAll(
            BrowserDisplayToolbarAction.PageActionsStartUpdated(buildSearchEngineSelector(selectedEngine)),
            BrowserDisplayToolbarAction.BrowserActionsEndUpdated(buildComposableToolbarBrowserEndActions(destination)),
            PageOriginUpdated(buildComposableToolbarPageOrigin(destination)),
            BrowserDisplayToolbarAction.NavigationActionsUpdated(buildNavigationActions(destination)),
        )
    }

    private suspend fun dispatchWebPageActions(destination: TabSessionState) {
        browserToolbarStore.dispatchAll(
            BrowserDisplayToolbarAction.BrowserActionsStartUpdated(
                buildComposableToolbarBrowserStartActions(destination)
            ),
            BrowserDisplayToolbarAction.BrowserActionsEndUpdated(buildComposableToolbarBrowserEndActions(destination)),
            BrowserDisplayToolbarAction.PageActionsStartUpdated(buildComposableToolbarPageStartActions(destination)),
            BrowserDisplayToolbarAction.PageActionsEndUpdated(buildComposableToolbarPageEndActions(destination)),
            BrowserDisplayToolbarAction.NavigationActionsUpdated(buildNavigationActions(destination)),
            PageOriginUpdated(buildComposableToolbarPageOrigin(destination)),
        )
    }

    private val currentOpenedTabsCount: Int
        get() {
            val store = context.components.core.store
            return store.state.selectedTab?.let {
                store.state.getNormalOrPrivateTabs(it.content.private).size
            } ?: store.state.tabs.size
        }

    private fun buildComposableToolbarPageStartActions(tab: TabSessionState?): List<Action> {
        return listOf(ToolbarActionConfig(ToolbarAction.SiteInfo))
            .filter { config ->
                config.isVisible()
            }
            .map { config ->
                buildAction(config.action, tab)
            }
    }

    private fun buildComposableToolbarPageEndActions(tab: TabSessionState?): List<Action> {
        val settings = context.components.settings
        val isWideScreen = context.isWideWindow()
        val tabStripEnabled = settings.isTabStripEnabled
        val shareShortcutEnabled = ShortcutType.fromValue(settings.toolbarSimpleShortcutKey) == ShortcutType.SHARE

        return listOf(
                ToolbarActionConfig(ToolbarAction.Share) {
                    isWideScreen && !tabStripEnabled && !shareShortcutEnabled
                }
            )
            .filter { config ->
                config.isVisible()
            }
            .map { config ->
                buildAction(config.action, tab)
            }
    }

    private fun buildComposableToolbarBrowserStartActions(tab: TabSessionState?): List<Action> {
        val isWideScreen = context.isWideWindow()

        return listOf(
                ToolbarActionConfig(ToolbarAction.Back) { isWideScreen },
                ToolbarActionConfig(ToolbarAction.Forward) { isWideScreen },
                ToolbarActionConfig(ToolbarAction.RefreshOrStop) { isWideScreen },
            )
            .filter { config ->
                config.isVisible()
            }
            .map { config ->
                buildAction(config.action, tab)
            }
    }

    private suspend fun buildComposableToolbarBrowserEndActions(tab: TabSessionState?): List<Action> {
        val settings = context.components.settings
        val isWideWindow = context.isWideWindow()
        val isTallWindow = context.isTallWindow()
        val shouldUseExpandedToolbar = settings.shouldUseExpandedToolbar

        val primarySlotAction = ShortcutType.fromValue(settings.activeSimpleToolbarShortcutKey)?.toToolbarAction(tab)

        return listOfNotNull(
                primarySlotAction?.let {
                    ToolbarActionConfig(primarySlotAction) {
                        (!shouldUseExpandedToolbar || !isTallWindow || isWideWindow) &&
                            tab?.content?.url != ABOUT_HOME_URL
                    }
                },
                ToolbarActionConfig(ToolbarAction.TabCounter) {
                    !shouldUseExpandedToolbar || !isTallWindow || isWideWindow
                },
                ToolbarActionConfig(ToolbarAction.Menu) {
                    !shouldUseExpandedToolbar || !isTallWindow || isWideWindow
                },
            )
            .filter { config ->
                config.isVisible()
            }
            .map { config ->
                buildAction(config.action, tab)
            }
    }

    private suspend fun buildNavigationActions(tab: TabSessionState): List<Action> {
        val settings = context.components.settings
        val isWideWindow = context.isWideWindow()
        val isTallWindow = context.isTallWindow()
        val shouldUseExpandedToolbar = settings.shouldUseExpandedToolbar

        val primarySlotAction =
            ShortcutType.fromValue(settings.toolbarExpandedShortcutKey)?.toToolbarAction(tab) ?: getBookmarkAction(tab)

        return listOf(
                ToolbarActionConfig(primarySlotAction) { shouldUseExpandedToolbar && isTallWindow && !isWideWindow },
                ToolbarActionConfig(ToolbarAction.Share) { shouldUseExpandedToolbar && isTallWindow && !isWideWindow },
                ToolbarActionConfig(ToolbarAction.NewTab) { shouldUseExpandedToolbar && isTallWindow && !isWideWindow },
                ToolbarActionConfig(ToolbarAction.TabCounter) {
                    shouldUseExpandedToolbar && isTallWindow && !isWideWindow
                },
                ToolbarActionConfig(ToolbarAction.Menu) { shouldUseExpandedToolbar && isTallWindow && !isWideWindow },
            )
            .filter { config ->
                config.isVisible()
            }
            .map { config ->
                buildAction(config.action, tab)
            }
    }

    private suspend fun buildComposableToolbarPageOrigin(tab: TabSessionState): PageOrigin {
        val url = tab.content.url

        val displayUrl =
            if (url == ABOUT_HOME_URL) {
                ""
            } else {
                val spannedUrl = url.applyRegistrableDomainSpan(context.components.publicSuffixList)
                UrlStringUtils.toDisplayUrl(spannedUrl)
            }

        return PageOrigin(
            hint = R.string.search_hint,
            title = null,
            url = displayUrl,
            onClick = object : BrowserToolbarEvent {},
        )
    }

    private suspend fun getBookmarkAction(tab: TabSessionState?): ToolbarAction {
        val isBookmarked =
            tab?.content?.url?.let { url ->
                context.components.core.bookmarksStorage.getBookmarksWithUrl(url).getOrDefault(emptyList()).isNotEmpty()
            } ?: return ToolbarAction.Bookmark

        return if (isBookmarked) ToolbarAction.EditBookmark else ToolbarAction.Bookmark
    }

    private suspend fun ShortcutType.toToolbarAction(tab: TabSessionState?) =
        when (this) {
            ShortcutType.NEW_TAB -> ToolbarAction.NewTab
            ShortcutType.SHARE -> ToolbarAction.Share
            ShortcutType.BOOKMARK -> getBookmarkAction(tab)
            ShortcutType.TRANSLATE ->
                when (isTranslationsFeatureAvailable()) {
                    true -> ToolbarAction.Translate
                    else -> ToolbarAction.NewTab
                }
            ShortcutType.HOMEPAGE -> ToolbarAction.Homepage
            ShortcutType.BACK -> ToolbarAction.Back
            ShortcutType.SUMMARIZE ->
                when {
                    summarizationFeatureSettings.shouldShowFeature -> ToolbarAction.Summarize
                    // The tab strip already provides a new tab button, so fall back to the default tab strip shortcut.
                    context.components.settings.isTabStripEnabled -> ToolbarAction.Share
                    else -> ToolbarAction.NewTab
                }
            ShortcutType.NONE -> null
        }

    private suspend fun isTranslationsFeatureAvailable(): Boolean {
        val isTranslationEngineSupported = browserStore.state.translationEngine.isEngineSupported ?: false
        return isTranslationEngineSupported &&
            FxNimbus.features.translations.value().mainFlowToolbarEnabled &&
            translationsFeatureSettings.isEnabled.first()
    }
}
