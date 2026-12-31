/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.menu.middleware

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import mozilla.components.compose.menu.data.MenuItemsGroup
import mozilla.components.compose.menu.store.CustomizableMenuAction
import mozilla.components.compose.menu.store.CustomizableMenuAction.AttemptedRemovalOfMandatorySection
import mozilla.components.compose.menu.store.CustomizableMenuAction.BackPressed
import mozilla.components.compose.menu.store.CustomizableMenuAction.CustomizationStatusChanged
import mozilla.components.compose.menu.store.CustomizableMenuAction.EditGroupItemsClicked
import mozilla.components.compose.menu.store.CustomizableMenuAction.GroupActionsShown
import mozilla.components.compose.menu.store.CustomizableMenuAction.Init
import mozilla.components.compose.menu.store.CustomizableMenuAction.MenuStructureChanged
import mozilla.components.compose.menu.store.CustomizableMenuAction.PreviewClicked
import mozilla.components.compose.menu.store.CustomizableMenuAction.ResetToDefaultConfirmed
import mozilla.components.compose.menu.store.CustomizableMenuAction.Update
import mozilla.components.compose.menu.store.CustomizableMenuState
import mozilla.components.compose.menu.store.CustomizableMenuStore
import mozilla.components.compose.menu.store.MenuEvent
import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction.SnackbarAction
import org.mozilla.fenix.components.menu.CustomizedMenuInfo
import org.mozilla.fenix.components.menu.CustomizedSectionInfo
import org.mozilla.fenix.components.menu.MenuBuilder
import org.mozilla.fenix.components.menu.MenuCustomizationRepository
import org.mozilla.fenix.components.menu.MenuItemsRegistry
import org.mozilla.fenix.components.menu.configuration.BrowserMenuConfiguration
import org.mozilla.fenix.utils.Settings

/**
 * [CustomizableMenuStore] middleware responsible with handling the user interactions for customizing the menu
 * structure.
 *
 * @param repository [MenuCustomizationRepository] persisting the user's customization of the browser menu.
 * @param registry [MenuItemsRegistry] with the providers of the items of all the sections of the browser menu.
 * @param isToolbarAtBottom Whether the toolbar is shown at the bottom of the screen.
 * @param isExpandedToolbarEnabled Whether the expanded toolbar is used.
 * @param scope [CoroutineScope] tied to the lifetime of the screen, on which to read the current structure.
 * @param appStore [AppStore] showing the snackbars of the screen.
 * @param cannotHideSectionMessage Localized message telling the user a section cannot be removed from the menu.
 * @param settings [Settings] application settings updated when the browser menu differs from its default structure.
 * @param isCustomizeMenuBannerEnabled Whether the banner promoting the menu customization may be shown, by default
 *   whether menu customization is enabled by Nimbus or the secret setting. If not, customizing the menu leaves the
 *   banner settings untouched.
 */
class CustomizeMenuMiddleware(
    private val repository: MenuCustomizationRepository,
    private val registry: MenuItemsRegistry,
    private val isToolbarAtBottom: Boolean,
    private val isExpandedToolbarEnabled: Boolean,
    private val scope: CoroutineScope,
    private val appStore: AppStore,
    private val cannotHideSectionMessage: String,
    private val settings: Settings,
    private val isCustomizeMenuBannerEnabled: Boolean = settings.isMenuCustomizationScreenEnabled,
) : Middleware<CustomizableMenuState, CustomizableMenuAction> {
    override fun invoke(
        store: Store<CustomizableMenuState, CustomizableMenuAction>,
        next: (CustomizableMenuAction) -> Unit,
        action: CustomizableMenuAction,
    ) {
        next(action)

        when (action) {
            is Init -> showInitialMenuStructure(store)
            is MenuStructureChanged -> saveMenuStructure(store, action)
            is ResetToDefaultConfirmed -> resetToDefault(store)
            is AttemptedRemovalOfMandatorySection ->
                appStore.dispatch(SnackbarAction.ShowSnackbar(title = cannotHideSectionMessage))
            is MenuEvent,
            is Update,
            is GroupActionsShown,
            is BackPressed,
            is PreviewClicked,
            is EditGroupItemsClicked,
            is CustomizationStatusChanged -> Unit
        }
    }

    private fun saveMenuStructure(
        store: Store<CustomizableMenuState, CustomizableMenuAction>,
        action: MenuStructureChanged,
    ) {
        val (hiddenSections, visibleSections) = action.items.partition { it.id in action.hiddenGroupIds }
        val visibleSectionIds = visibleSections.map { it.id }
        // Once moved, the navigation section stays independent of the toolbar, wherever it is shown, until the menu is
        // restored to its default structure.
        val isNavigationSectionMoved =
            repository.customizedMenuInfo.value?.isNavigationSectionMoved == true ||
                BrowserMenuConfiguration.isNavigationSectionMoved(
                    visibleSectionIds,
                    isToolbarAtBottom,
                    isExpandedToolbarEnabled,
                )
        val newMenuInfo =
            CustomizedMenuInfo(
                visibleSectionIds = visibleSectionIds,
                hiddenSectionIds = hiddenSections.map { it.id },
                isNavigationSectionMoved = isNavigationSectionMoved,
            )
        repository.save(newMenuInfo)

        val isCustomized = isCustomized(newMenuInfo, repository.customizedSectionsInfo.value.orEmpty())
        if (isCustomizeMenuBannerEnabled && isCustomized) {
            settings.shouldShowCustomizeMenuBanner = false
        }
        if (isCustomized != store.state.isCustomized) {
            store.dispatch(CustomizationStatusChanged(isCustomized))
        }
    }

    private fun showInitialMenuStructure(store: Store<CustomizableMenuState, CustomizableMenuAction>) {
        val customization = repository.customizedMenuInfo.value
        val sectionsCustomization = repository.customizedSectionsInfo.value
        if (customization != null && sectionsCustomization != null) {
            dispatchMenuStructure(
                store,
                customization,
                sectionsCustomization,
                menuBuilderFor(sectionsCustomization).currentMenuStructure,
            )
        } else {
            scope.launch {
                val loadedCustomization = repository.customizedMenuInfo.filterNotNull().first()
                val loadedSectionsCustomization = repository.customizedSectionsInfo.filterNotNull().first()
                dispatchMenuStructure(
                    store,
                    loadedCustomization,
                    loadedSectionsCustomization,
                    menuBuilderFor(loadedSectionsCustomization).menuStructure.first(),
                )
            }
        }
    }

    private fun menuBuilderFor(sectionsCustomization: Map<String, CustomizedSectionInfo>) =
        MenuBuilder(registry, BrowserMenuConfiguration.allSections(sectionsCustomization))

    private fun dispatchMenuStructure(
        store: Store<CustomizableMenuState, CustomizableMenuAction>,
        customization: CustomizedMenuInfo,
        sectionsCustomization: Map<String, CustomizedSectionInfo>,
        menuStructure: List<MenuItemsGroup>,
    ) {
        val groups = menuStructure.associateBy { it.id }
        val shownSections =
            BrowserMenuConfiguration.customizableSections(isToolbarAtBottom, isExpandedToolbarEnabled, customization)
        val hiddenSections = BrowserMenuConfiguration.hiddenSections(customization)
        val isCustomized = isCustomized(customization, sectionsCustomization)
        if (isCustomizeMenuBannerEnabled && isCustomized) {
            settings.shouldShowCustomizeMenuBanner = false
        }

        store.dispatch(
            Update(
                items = (shownSections + hiddenSections).mapNotNull { groups[it.id] },
                mandatoryGroupIds = BrowserMenuConfiguration.REQUIRED_SECTION_IDS,
                hiddenGroupIds = hiddenSections.map { it.id }.toSet(),
                isCustomized = isCustomized,
                editableGroupIds = BrowserMenuConfiguration.ITEMS_CUSTOMIZABLE_SECTION_IDS,
            )
        )
    }

    private fun isCustomized(
        customization: CustomizedMenuInfo,
        sectionsCustomization: Map<String, CustomizedSectionInfo>,
    ) =
        BrowserMenuConfiguration.isCustomized(
            customizationInfo = customization,
            isToolbarAtBottom = isToolbarAtBottom,
            isExpandedToolbarEnabled = isExpandedToolbarEnabled,
            customizedSectionsInfo = sectionsCustomization,
        )

    private fun resetToDefault(store: Store<CustomizableMenuState, CustomizableMenuAction>) = scope.launch {
        repository.reset()

        val defaultInfo = BrowserMenuConfiguration.defaultMenuInfo(isToolbarAtBottom, isExpandedToolbarEnabled)
        dispatchMenuStructure(store, defaultInfo, emptyMap(), menuBuilderFor(emptyMap()).menuStructure.first())
    }
}
