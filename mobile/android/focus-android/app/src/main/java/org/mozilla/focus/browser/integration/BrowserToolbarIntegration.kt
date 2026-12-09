/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.browser.integration

import android.graphics.Color
import android.widget.LinearLayout
import androidx.annotation.VisibleForTesting
import androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
import androidx.appcompat.content.res.AppCompatResources
import androidx.cardview.R as cardViewR
import androidx.compose.material3.Text
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.content.res.ResourcesCompat
import androidx.core.view.children
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.distinctUntilChangedBy
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapNotNull
import mozilla.components.browser.state.selector.findCustomTab
import mozilla.components.browser.state.selector.findCustomTabOrSelectedTab
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.browser.toolbar.BrowserToolbar
import mozilla.components.browser.toolbar.R as toolbarR
import mozilla.components.browser.toolbar.display.DisplayToolbar.Indicators
import mozilla.components.compose.cfr.CfrPopup
import mozilla.components.compose.cfr.CfrPopupBackground
import mozilla.components.compose.cfr.CfrPopupProperties
import mozilla.components.compose.menu.store.MenuState
import mozilla.components.compose.menu.store.MenuStore
import mozilla.components.feature.customtabs.CustomTabsToolbarFeature
import mozilla.components.feature.customtabs.getConfiguredColorSchemeParams
import mozilla.components.feature.session.SessionUseCases
import mozilla.components.feature.tabs.CustomTabsUseCases
import mozilla.components.feature.tabs.toolbar.TabCounterToolbarButton
import mozilla.components.feature.toolbar.ToolbarBehaviorController
import mozilla.components.feature.toolbar.ToolbarFeature
import mozilla.components.feature.toolbar.ToolbarPresenter
import mozilla.components.lib.state.ext.flowScoped
import mozilla.components.support.base.feature.LifecycleAwareFeature
import mozilla.components.support.ktx.android.view.hideKeyboard
import mozilla.components.support.utils.ColorUtils.getReadableTextColor
import mozilla.components.support.utils.ColorUtils.getSecondaryReadableTextColor
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.GleanMetrics.TabCount
import org.mozilla.focus.GleanMetrics.TrackingProtection
import org.mozilla.focus.R
import org.mozilla.focus.ext.components
import org.mozilla.focus.ext.isCustomTab
import org.mozilla.focus.ext.isTablet
import org.mozilla.focus.ext.settings
import org.mozilla.focus.fragment.BrowserFragment
import org.mozilla.focus.menu.BrowserMenuCallbacks
import org.mozilla.focus.menu.CustomTabMenuItemsMiddleware
import org.mozilla.focus.menu.MenuItems
import org.mozilla.focus.menu.MenuMiddleware
import org.mozilla.focus.menu.MenuToolbarAction
import org.mozilla.focus.menu.browser.BrowserMenu
import org.mozilla.focus.menu.browser.CustomTabMenu
import org.mozilla.focus.nimbus.FocusNimbus
import org.mozilla.focus.state.AppAction
import org.mozilla.focus.ui.theme.focusTypography

private const val TAB_COUNTER_ACTION_WEIGHT = 1
private const val MENU_ACTION_WEIGHT = 2

// The menu button of a custom tab must have the largest weight of all its toolbar items to stay right aligned.
private const val CUSTOM_TAB_MENU_ACTION_WEIGHT = Int.MAX_VALUE

/** Integration for the browser toolbar, managing its behavior and display. */
@Suppress("LongParameterList", "LargeClass")
class BrowserToolbarIntegration(
    private val store: BrowserStore,
    private val toolbar: BrowserToolbar,
    private val fragment: BrowserFragment,
    private val currentTabId: String,
    private val menuCallbacks: BrowserMenuCallbacks,
    private val sessionUseCases: SessionUseCases,
    customTabsUseCases: CustomTabsUseCases,
    private val onUrlLongClicked: () -> Boolean,
    private val eraseActionListener: () -> Unit,
    private val tabCounterListener: () -> Unit,
    private val customTabId: String? = null,
    private val isOnboardingTab: Boolean = false,
    renderStyle: ToolbarFeature.RenderStyle = ToolbarFeature.RenderStyle.ColoredUrl,
    private val coroutineDispatcher: CoroutineDispatcher = Dispatchers.Main,
) : LifecycleAwareFeature {
    val backgroundColor =
        customTabId
            ?.let { store.state.findCustomTab(it)?.config }
            ?.getConfiguredColorSchemeParams(
                currentNightMode = toolbar.context.resources.configuration.uiMode,
                preferredNightMode = MODE_NIGHT_FOLLOW_SYSTEM,
            )
            ?.toolbarColor

    private val presenter =
        ToolbarPresenter(
            toolbar,
            store,
            customTabId,
            urlRenderConfiguration =
                ToolbarFeature.UrlRenderConfiguration(
                    toolbar.context.components.publicSuffixList,
                    if (backgroundColor != null) {
                        getReadableTextColor(backgroundColor)
                    } else {
                        ContextCompat.getColor(toolbar.context, R.color.primaryText)
                    },
                    if (backgroundColor != null) {
                        getSecondaryReadableTextColor(backgroundColor)
                    } else {
                        ContextCompat.getColor(toolbar.context, R.color.secondaryText)
                    },
                    renderStyle,
                ),
        )

    @VisibleForTesting internal var securityIndicatorScope: CoroutineScope? = null

    @VisibleForTesting internal var eraseTabsCfrScope: CoroutineScope? = null

    @VisibleForTesting internal var trackingProtectionCfrScope: CoroutineScope? = null

    private var tabsCounterScope: CoroutineScope? = null
    private var customTabsFeature: CustomTabsToolbarFeature? = null
    private var navigationButtonsIntegration: NavigationButtonsIntegration? = null
    private val eraseAction =
        BrowserToolbar.Button(
            imageDrawable =
                AppCompatResources.getDrawable(
                    toolbar.context,
                    iconsR.drawable.mozac_ic_delete_24,
                )!!,
            contentDescription = toolbar.context.getString(R.string.content_description_erase),
            iconTintColorResource = R.color.primaryText,
            listener = {
                val openedTabs = store.state.tabs.size
                TabCount.eraseButtonTapped.record(TabCount.EraseButtonTappedExtra(openedTabs))

                eraseActionListener.invoke()
            },
        )
    private val tabsAction =
        TabCounterToolbarButton(
            lifecycleOwner = fragment,
            showTabs = {
                toolbar.hideKeyboard()
                tabCounterListener.invoke()
            },
            store = store,
            showMaskInPrivateMode = false,
            weight = { TAB_COUNTER_ACTION_WEIGHT },
        )
    private val menuAction =
        MenuToolbarAction(
            iconTintColor = backgroundColor?.let { getReadableTextColor(it) },
            weight = { if (customTabId == null) MENU_ACTION_WEIGHT else CUSTOM_TAB_MENU_ACTION_WEIGHT },
        ) { scope, onDismiss ->
            when (customTabId) {
                null -> buildBrowserMenuStore(scope, onDismiss)
                else -> buildCustomTabMenuStore(customTabId, scope, onDismiss)
            }
        }

    private fun buildBrowserMenuStore(
        scope: CoroutineScope,
        onDismiss: () -> Unit,
    ): MenuStore {
        val menu =
            BrowserMenu(
                browserStore = store,
                appStore = toolbar.context.components.appStore,
                context = toolbar.context,
            )

        return MenuStore(
            initialState = MenuState(menuGroups = menu.currentMenuGroups()),
            middleware = listOf(buildMenuMiddleware(menu, scope, onDismiss)),
        )
    }

    private fun buildCustomTabMenuStore(
        customTabId: String,
        scope: CoroutineScope,
        onDismiss: () -> Unit,
    ): MenuStore {
        val context = toolbar.context
        val menu =
            CustomTabMenu(
                context = context,
                browserStore = store,
                customTabId = customTabId,
                appName = context.getString(R.string.app_name),
                isOnboardingTab = isOnboardingTab,
            )

        return MenuStore(
            initialState = MenuState(menuGroups = menu.currentMenuGroups(), attribution = menu.attribution),
            middleware =
                listOf(
                    buildMenuMiddleware(menu, scope, onDismiss),
                    CustomTabMenuItemsMiddleware(
                        context = context,
                        browserStore = store,
                        customTabId = customTabId,
                        onDismiss = onDismiss,
                    ),
                ),
        )
    }

    private fun buildMenuMiddleware(
        menu: MenuItems,
        scope: CoroutineScope,
        onDismiss: () -> Unit,
    ): MenuMiddleware {
        val components = toolbar.context.components
        return MenuMiddleware(
            menu = menu,
            sessionUseCases = sessionUseCases,
            appStore = components.appStore,
            browserStore = store,
            topSitesUseCases = components.topSitesUseCases,
            currentTabId = currentTabId,
            callbacks = menuCallbacks,
            onDismiss = onDismiss,
            scope = scope,
            applicationScope = components.applicationScope,
        )
    }

    @VisibleForTesting internal var toolbarController = ToolbarBehaviorController(toolbar, store, customTabId)

    init {
        val context = toolbar.context

        toolbar.display.apply {
            colors =
                colors.copy(
                    hint = ContextCompat.getColor(toolbar.context, R.color.urlBarHintText),
                    siteInfoIconInsecure = Color.TRANSPARENT,
                    text = ContextCompat.getColor(toolbar.context, R.color.primaryText),
                    menu = ContextCompat.getColor(toolbar.context, R.color.primaryText),
                )

            addTrackingProtectionIndicator()

            displayIndicatorSeparator = false

            setOnSiteInfoClickedListener {
                TrackingProtection.toolbarShieldClicked.add()
                fragment.showTrackingProtectionPanel()
            }

            onUrlClicked = {
                fragment.edit()
                false // Do not switch to edit mode
            }

            setOnUrlLongClickListener { onUrlLongClicked() }

            icons =
                icons.copy(
                    trackingProtectionTrackersBlocked =
                        AppCompatResources.getDrawable(
                            context,
                            iconsR.drawable.mozac_ic_shield_checkmark_24,
                        )!!,
                    trackingProtectionNothingBlocked =
                        AppCompatResources.getDrawable(
                            context,
                            iconsR.drawable.mozac_ic_shield_checkmark_24,
                        )!!,
                    trackingProtectionException =
                        AppCompatResources.getDrawable(
                            context,
                            iconsR.drawable.mozac_ic_shield_slash_24,
                        )!!,
                )
        }

        toolbar.display.setOnTrackingProtectionClickedListener {
            TrackingProtection.toolbarShieldClicked.add()
            fragment.showTrackingProtectionPanel()
        }

        if (customTabId != null) {
            customTabsFeature =
                CustomTabsToolbarFeature(
                    store,
                    toolbar,
                    sessionId = customTabId,
                    useCases = customTabsUseCases,
                    window = fragment.activity?.window,
                    closeListener = { fragment.closeCustomTab() },
                    forceActionButtonTinting = false,
                )
        }

        val isCustomTab = store.state.findCustomTabOrSelectedTab(customTabId)?.isCustomTab()

        if (context.isTablet() && isCustomTab == false) {
            navigationButtonsIntegration =
                NavigationButtonsIntegration(
                    context,
                    store,
                    toolbar,
                    sessionUseCases,
                    customTabId,
                )
        }

        if (isCustomTab == false) {
            toolbar.addNavigationAction(eraseAction)
            setUrlBackground()
        }
    }

    // Use the same background for display/edit modes.
    private fun setUrlBackground() {
        val urlBackground =
            ResourcesCompat.getDrawable(
                fragment.resources,
                R.drawable.toolbar_url_background,
                fragment.context?.theme,
            )
        toolbar.display.setUrlBackground(urlBackground)
    }

    private fun setBrowserActionButtons() {
        toolbar.addBrowserAction(menuAction)

        tabsCounterScope =
            store.flowScoped(dispatcher = coroutineDispatcher) { flow ->
                flow
                    .map { it.tabs.isNotEmpty() }
                    .distinctUntilChanged()
                    .collect { hasTabs ->
                        if (hasTabs) {
                            toolbar.addBrowserAction(tabsAction)
                        } else {
                            toolbar.removeBrowserAction(tabsAction)
                        }
                    }
            }
    }

    override fun start() {
        presenter.start()
        toolbarController.start()
        customTabsFeature?.start()
        navigationButtonsIntegration?.start()
        observerSecurityIndicatorChanges()
        if (store.state.findCustomTabOrSelectedTab(customTabId)?.isCustomTab() == false) {
            setBrowserActionButtons()
            observeEraseCfr()
        } else {
            toolbar.addBrowserAction(menuAction)
        }

        observeTrackingProtectionCfr()
    }

    @VisibleForTesting
    internal fun observeEraseCfr() {
        eraseTabsCfrScope =
            fragment.components?.appStore?.flowScoped(dispatcher = coroutineDispatcher) { flow ->
                flow
                    .mapNotNull { state -> state.showEraseTabsCfr }
                    .distinctUntilChanged()
                    .collect { showEraseCfr ->
                        if (showEraseCfr) {
                            val eraseActionView =
                                toolbar
                                    .findViewById<LinearLayout>(toolbarR.id.mozac_browser_toolbar_navigation_actions)
                                    .children
                                    .last()
                            CfrPopup(
                                    anchor = eraseActionView,
                                    properties =
                                        CfrPopupProperties(
                                            popupWidth = 256.dp,
                                            popupAlignment = CfrPopup.PopupAlignment.INDICATOR_CENTERED_IN_ANCHOR,
                                            popupBodyColors =
                                                CfrPopupBackground.Colors(
                                                    listOf(
                                                        ContextCompat.getColor(
                                                            fragment.requireContext(),
                                                            R.color.cfr_pop_up_shape_end_color,
                                                        ),
                                                        ContextCompat.getColor(
                                                            fragment.requireContext(),
                                                            R.color.cfr_pop_up_shape_start_color,
                                                        ),
                                                    )
                                                ),
                                            dismissButtonColor =
                                                ContextCompat.getColor(
                                                    fragment.requireContext(),
                                                    cardViewR.color.cardview_light_background,
                                                ),
                                            popupVerticalOffset = 0.dp,
                                        ),
                                    onDismiss = { onDismissEraseTabsCfr() },
                                    text = {
                                        Text(
                                            style = focusTypography.cfrTextStyle,
                                            text = fragment.getString(R.string.cfr_for_toolbar_delete_icon2),
                                            color = colorResource(R.color.cfr_text_color),
                                        )
                                    },
                                )
                                .apply {
                                    show()
                                }
                        }
                    }
            }
    }

    private fun onDismissEraseTabsCfr() {
        fragment.components?.appStore?.dispatch(AppAction.ShowEraseTabsCfrChange(false))
    }

    @VisibleForTesting
    internal fun observeTrackingProtectionCfr() {
        trackingProtectionCfrScope =
            fragment.components?.appStore?.flowScoped(dispatcher = coroutineDispatcher) { flow ->
                flow
                    .mapNotNull { state -> state.showTrackingProtectionCfrForTab }
                    .distinctUntilChanged()
                    .collect { showTrackingProtectionCfrForTab ->
                        if (showTrackingProtectionCfrForTab[store.state.selectedTabId] == true) {
                            CfrPopup(
                                    anchor =
                                        toolbar.findViewById(
                                            toolbarR.id.mozac_browser_toolbar_tracking_protection_indicator
                                        ),
                                    properties =
                                        CfrPopupProperties(
                                            popupWidth = 256.dp,
                                            popupAlignment = CfrPopup.PopupAlignment.INDICATOR_CENTERED_IN_ANCHOR,
                                            popupBodyColors =
                                                CfrPopupBackground.Colors(
                                                    listOf(
                                                        ContextCompat.getColor(
                                                            fragment.requireContext(),
                                                            R.color.cfr_pop_up_shape_end_color,
                                                        ),
                                                        ContextCompat.getColor(
                                                            fragment.requireContext(),
                                                            R.color.cfr_pop_up_shape_start_color,
                                                        ),
                                                    )
                                                ),
                                            dismissButtonColor =
                                                ContextCompat.getColor(
                                                    fragment.requireContext(),
                                                    cardViewR.color.cardview_light_background,
                                                ),
                                            popupVerticalOffset = 0.dp,
                                        ),
                                    onDismiss = { onDismissTrackingProtectionCfr() },
                                    text = {
                                        Text(
                                            style = focusTypography.cfrTextStyle,
                                            text = fragment.getString(R.string.cfr_for_toolbar_shield_icon2),
                                            color = colorResource(R.color.cfr_text_color),
                                        )
                                    },
                                )
                                .apply {
                                    show()
                                }
                        }
                    }
            }
    }

    private fun onDismissTrackingProtectionCfr() {
        store.state.selectedTabId?.let {
            fragment.components?.appStore?.dispatch(AppAction.ShowTrackingProtectionCfrChange(mapOf(it to false)))
        }
        fragment.requireContext().settings.shouldShowCfrForTrackingProtection = false
        FocusNimbus.features.onboarding.recordExposure()
        fragment.components?.appStore?.dispatch(AppAction.ShowEraseTabsCfrChange(true))
    }

    @VisibleForTesting
    internal fun observerSecurityIndicatorChanges() {
        securityIndicatorScope =
            store.flowScoped(dispatcher = coroutineDispatcher) { flow ->
                flow
                    .mapNotNull { state -> state.findCustomTabOrSelectedTab(customTabId) }
                    .distinctUntilChangedBy { tab -> tab.content.securityInfo }
                    .collect {
                        val secure = it.content.securityInfo.isSecure
                        val url = it.content.url.trim()
                        when {
                            secure && Indicators.SECURITY in toolbar.display.indicators -> {
                                addTrackingProtectionIndicator()
                            }

                            secure || Indicators.SECURITY in toolbar.display.indicators || url.startsWith("about:") -> {
                                // do nothing
                            }

                            else -> {
                                addSecurityIndicator()
                            }
                        }
                    }
            }
    }

    override fun stop() {
        presenter.stop()
        toolbarController.stop()
        customTabsFeature?.stop()
        navigationButtonsIntegration?.stop()
        stopObserverSecurityIndicatorChanges()
        toolbar.removeBrowserAction(tabsAction)
        toolbar.removeBrowserAction(menuAction)
        tabsCounterScope?.cancel()
        stopObserverEraseTabsCfrChanges()
        stopObserverTrackingProtectionCfrChanges()
    }

    @VisibleForTesting
    internal fun stopObserverTrackingProtectionCfrChanges() {
        trackingProtectionCfrScope?.cancel()
    }

    @VisibleForTesting
    internal fun stopObserverEraseTabsCfrChanges() {
        eraseTabsCfrScope?.cancel()
    }

    @VisibleForTesting
    internal fun stopObserverSecurityIndicatorChanges() {
        securityIndicatorScope?.cancel()
    }

    @VisibleForTesting
    internal fun addSecurityIndicator() {
        toolbar.display.indicators = listOf(Indicators.SECURITY)
    }

    @VisibleForTesting
    internal fun addTrackingProtectionIndicator() {
        toolbar.display.indicators = listOf(Indicators.TRACKING_PROTECTION)
    }
}
