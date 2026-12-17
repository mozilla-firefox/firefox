/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
package org.mozilla.fenix.tabgroups.flow

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.annotation.VisibleForTesting
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.fragment.app.DialogFragment
import androidx.fragment.compose.content
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.fragment.navArgs
import androidx.navigation3.runtime.NavEntry
import androidx.navigation3.runtime.entryProvider
import androidx.navigation3.scene.DialogSceneStrategy
import androidx.navigation3.ui.NavDisplay
import mozilla.components.compose.base.theme.layout.AcornWindowSize
import mozilla.components.compose.draggable.NoOpItemInteractionHandler
import mozilla.components.lib.state.helpers.StoreProvider.Companion.storeProvider
import mozilla.components.support.base.feature.ViewBoundFeatureWrapper
import org.mozilla.fenix.R
import org.mozilla.fenix.compose.navigation.BottomSheetSceneStrategy
import org.mozilla.fenix.ext.requireComponents
import org.mozilla.fenix.tabgroups.AddToTabGroup
import org.mozilla.fenix.tabgroups.CloseLastTabAndDeleteTabGroupConfirmationDialog
import org.mozilla.fenix.tabgroups.DeleteTabGroupConfirmationDialog
import org.mozilla.fenix.tabgroups.EditTabGroup
import org.mozilla.fenix.tabgroups.EnrichedTabGroupBinding
import org.mozilla.fenix.tabgroups.ExpandedTabGroup
import org.mozilla.fenix.tabgroups.UngroupTabGroupConfirmationDialog
import org.mozilla.fenix.tabgroups.expandedTabGroupActions
import org.mozilla.fenix.tabgroups.shareTabGroup
import org.mozilla.fenix.tabstray.data.TabsTrayItem
import org.mozilla.fenix.tabstray.data.toTabStorageUpdate
import org.mozilla.fenix.tabstray.redux.action.TabGroupAction
import org.mozilla.fenix.theme.FirefoxTheme
import org.mozilla.fenix.utils.Settings

/** Fragment that hosts Tab Group feature flows outside the TabsTray. */
class TabGroupFlowFragment : DialogFragment() {

    @VisibleForTesting internal lateinit var store: TabGroupFlowStore
    private val enrichedTabGroupBinding = ViewBoundFeatureWrapper<EnrichedTabGroupBinding>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setStyle(STYLE_NO_FRAME, R.style.TabGroupFlowDialogStyle)
    }

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View {
        store = setupStore()
        return content {
            val state by store.stateFlow.collectAsStateWithLifecycle()

            LaunchedEffect(state.backStack) {
                // Root will always be in the stack
                if (state.backStack.size <= 1) {
                    // This will commit a fragment transaction, so cannot happen after onSaveInstanceState()
                    // unless state loss is allowed
                    dismissAllowingStateLoss()
                }
            }
            FirefoxTheme {
                val windowSize = FirefoxTheme.windowSize
                val sceneStrategies = remember {
                    listOf(BottomSheetSceneStrategy<TabGroupFlowDestination>(), DialogSceneStrategy())
                }
                NavDisplay(
                    backStack = state.backStack,
                    onBack = { store.dispatch(TabGroupAction.NavigateBackInvoked) },
                    sceneStrategies = sceneStrategies,
                    entryProvider = getEntryProvider(state = state, windowSize = windowSize),
                )
            }
        }
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)

        enrichedTabGroupBinding.set(
            feature =
                EnrichedTabGroupBinding(
                    tabDataCoordinator = requireComponents.tabDataCoordinator,
                    store = store,
                ),
            owner = this,
            view = view,
        )
    }

    @VisibleForTesting
    @OptIn(ExperimentalMaterial3Api::class)
    @Composable
    internal fun getEntryProvider(
        state: TabGroupFlowState,
        windowSize: AcornWindowSize,
    ): (TabGroupFlowDestination) -> NavEntry<TabGroupFlowDestination> {
        val resources = LocalResources.current
        return entryProvider {
            entry<TabGroupFlowDestination.Root> {}
            entry<TabGroupFlowDestination.EditTabGroup>(
                metadata =
                    BottomSheetSceneStrategy.bottomSheet(
                        skipPartiallyExpanded = true,
                        handleContentDescription =
                            stringResource(id = R.string.edit_tab_group_bottom_sheet_grabber_content_description),
                    )
            ) {
                RenderEditTabGroup(dispatcher = store::dispatch, state = state)
            }

            entry<TabGroupFlowDestination.AddToTabGroup>(
                metadata =
                    BottomSheetSceneStrategy.bottomSheet(
                        handleContentDescription =
                            stringResource(id = R.string.add_to_tab_group_bottom_sheet_grabber_content_description)
                    )
            ) { destination ->
                RenderAddToTabGroup(state = state, dispatcher = store::dispatch, destination = destination)
            }

            entry<TabGroupFlowDestination.MoveToTabGroup>(
                metadata =
                    BottomSheetSceneStrategy.bottomSheet(
                        handleContentDescription =
                            stringResource(id = R.string.add_to_tab_group_bottom_sheet_grabber_content_description)
                    )
            ) {
                RenderMoveToTabGroup(state = state, dispatcher = store::dispatch, destination = it)
            }

            entry<TabGroupFlowDestination.ExpandedTabGroup>(
                metadata = { destination ->
                    BottomSheetSceneStrategy.bottomSheet(
                        handleContentDescription = resources.getString(R.string.tab_group_sheet_dismiss_description),
                        fullyExpandOnFirstOpen =
                            destination.group.shouldFullyExpandOnFirstOpen(windowSize = windowSize),
                    )
                }
            ) { args ->
                ExpandedTabGroupEntry(group = args.group, state = state)
            }

            entry<TabGroupFlowDestination.MoveLastTabAndDeleteGroupDialog>(metadata = DialogSceneStrategy.dialog()) {
                args ->
                RenderMoveLastTabAndDeleteTabGroupConfirmationDialog(dispatcher = store::dispatch, args = args)
            }

            entry<TabGroupFlowDestination.DeleteTabGroupConfirmationDialog>(metadata = DialogSceneStrategy.dialog()) {
                RenderDeleteTabGroupConfirmationDialog(group = it.group)
            }

            entry<TabGroupFlowDestination.UngroupTabGroupConfirmationDialog>(metadata = DialogSceneStrategy.dialog()) {
                RenderUngroupTabGroupConfirmationDialog(group = it.group)
            }

            entry<TabGroupFlowDestination.CloseTabAndDeleteGroupConfirmationDialog>(
                metadata = DialogSceneStrategy.dialog()
            ) {
                RenderCloseTabAndDeleteGroupConfirmationDialog(group = it.group)
            }
        }
    }

    @Composable
    private fun RenderDeleteTabGroupConfirmationDialog(group: TabsTrayItem.TabGroup) {
        DeleteTabGroupConfirmationDialog(
            onConfirmDelete = { store.dispatch(TabGroupAction.DeleteConfirmed(group)) },
            onCancel = { store.dispatch(TabGroupAction.NavigateBackInvoked) },
        )
    }

    @Composable
    private fun RenderUngroupTabGroupConfirmationDialog(group: TabsTrayItem.TabGroup) {
        UngroupTabGroupConfirmationDialog(
            onConfirmUngroup = { dontAskAgain ->
                store.dispatch(TabGroupAction.UngroupConfirmed(group = group, dontAskAgain = dontAskAgain))
            },
            onCancel = { store.dispatch(TabGroupAction.NavigateBackInvoked) },
        )
    }

    @Composable
    private fun RenderCloseTabAndDeleteGroupConfirmationDialog(group: TabsTrayItem.TabGroup) {
        CloseLastTabAndDeleteTabGroupConfirmationDialog(
            onConfirmDelete = { store.dispatch(TabGroupAction.CloseTabAndDeleteGroupConfirmed(group)) },
            onCancel = { store.dispatch(TabGroupAction.NavigateBackInvoked) },
        )
    }

    @Composable
    private fun ExpandedTabGroupEntry(
        group: TabsTrayItem.TabGroup,
        state: TabGroupFlowState,
    ) {
        val expandedGroup = state.groups.find { it.id == group.id } ?: group
        val dotColor = expandedGroup.theme.primary.toArgb()
        ExpandedTabGroup(
            group = expandedGroup,
            actions =
                expandedTabGroupActions(
                    group = expandedGroup,
                    homepageAsNewTabEnabled = state.config.homepageAsNewTabEnabled,
                    dispatch = store::dispatch,
                    onTabClick = {
                        requireComponents.useCases.tabsUseCases.selectTab(it.id)
                        store.dispatch(TabGroupAction.NavigateBackInvoked)
                    },
                    onShareClick = { shareTabGroup(group = expandedGroup, dotColor = dotColor) },
                ),
            displayTabsInGrid = state.config.displayTabsInGrid,
            itemInteractionHandler = NoOpItemInteractionHandler,
        )
    }

    private fun setupStore(): TabGroupFlowStore {
        val settings = requireComponents.settings
        val args by navArgs<TabGroupFlowFragmentArgs>()

        return storeProvider.get { restoredState ->
            TabGroupFlowStore(
                initialState =
                    restoredState?.copy(
                        config =
                            restoredState.config.copy(
                                displayTabsInGrid = settings.gridTabView,
                                homepageAsNewTabEnabled = settings.enableHomepageAsNewTab,
                            )
                    ) ?: createInitialState(settings = settings, args = args),
                middlewares =
                    listOf(
                        TabGroupFlowTelemetryMiddleware(args.entryPoint.accessPoint),
                        TabGroupFlowSnackBarMiddleware(
                            appStore = requireComponents.appStore,
                            tabGroupStripEnabled = settings.shouldShowTabGroupsStrip,
                        ),
                        TabGroupFlowStorageMiddleware(
                            tabDataCoordinator = requireComponents.tabDataCoordinator,
                            uiStateRepository = requireComponents.core.tabManagerUiStateRepository,
                        ),
                    ),
            )
        }
    }

    @Composable
    private fun RenderAddToTabGroup(
        state: TabGroupFlowState,
        dispatcher: (TabGroupAction) -> Unit,
        destination: TabGroupFlowDestination.AddToTabGroup,
    ) {
        AddToTabGroup(
            tabGroups = state.groups,
            onAddToNewTabGroup = {
                dispatcher(TabGroupAction.TabAddedToNewTabGroup(tabId = destination.tabId))
            },
            onAddToExistingTabGroup = { group ->
                dispatcher(
                    TabGroupAction.TabAddedToExistingTabGroup(
                        groupId = group.id,
                        tabId = destination.tabId,
                        groupTitle = group.title,
                    )
                )
            },
        )
    }

    @Composable
    private fun RenderMoveToTabGroup(
        state: TabGroupFlowState,
        dispatcher: (TabGroupAction) -> Unit,
        destination: TabGroupFlowDestination.MoveToTabGroup,
    ) {
        AddToTabGroup(
            tabGroups = state.moveTargetGroups(destination.tabId),
            onAddToNewTabGroup = {
                dispatcher(TabGroupAction.TabAddedToNewTabGroup(tabId = destination.tabId))
            },
            onAddToExistingTabGroup = { group ->
                dispatcher(
                    TabGroupAction.ExistingGroupSelectedForMove(
                        groupId = group.id,
                        tabId = destination.tabId,
                        groupTitle = group.title,
                    )
                )
            },
        )
    }

    @Composable
    private fun RenderEditTabGroup(dispatcher: (TabGroupAction) -> Unit, state: TabGroupFlowState) {
        val formState = state.formState
        requireNotNull(formState) {
            "Form state must not be null when navigating to the edit sheet"
        }

        EditTabGroup(
            formState = formState,
            onTabGroupNameChange = { newName ->
                dispatcher(TabGroupAction.NameChanged(newName))
            },
            onTabGroupThemeChange = { newTheme ->
                dispatcher(TabGroupAction.ThemeChanged(newTheme))
            },
            onConfirmSave = {
                dispatcher(TabGroupAction.SaveClicked)
            },
        )
    }

    @Composable
    private fun RenderMoveLastTabAndDeleteTabGroupConfirmationDialog(
        dispatcher: (TabGroupAction) -> Unit,
        args: TabGroupFlowDestination.MoveLastTabAndDeleteGroupDialog,
    ) {
        MoveLastTabAndDeleteTabGroupConfirmationDialog(
            sourceTabGroupTitle = args.sourceGroupTitle,
            destinationTabGroupTitle = args.destinationGroupTitle,
            onConfirmDelete = {
                dispatcher(
                    TabGroupAction.MoveTabAndDeleteGroupConfirmed(
                        sourceGroupId = args.sourceGroupId,
                        destinationGroupId = args.destinationGroupId,
                        destinationGroupTitle = args.destinationGroupTitle,
                    )
                )
            },
            onCancel = {
                dispatcher(TabGroupAction.MoveTabAndDeleteGroupCanceled)
            },
        )
    }

    @VisibleForTesting
    internal fun createInitialState(
        settings: Settings,
        args: TabGroupFlowFragmentArgs,
    ): TabGroupFlowState {
        return TabGroupFlowState(
            backStack = buildBackStack(args.entryPoint),
            config =
                TabGroupFlowState.Config(
                    homepageAsNewTabEnabled = settings.enableHomepageAsNewTab,
                    displayTabsInGrid = settings.gridTabView,
                ),
            entryPoint = args.entryPoint,
        )
    }

    private fun buildBackStack(tabGroupFlowEntryPoint: TabGroupFlowEntryPoint): List<TabGroupFlowDestination> {
        val destination =
            when (tabGroupFlowEntryPoint) {
                is TabGroupFlowEntryPoint.AddTabToGroup -> {
                    TabGroupFlowDestination.AddToTabGroup(tabId = tabGroupFlowEntryPoint.tabId)
                }
                is TabGroupFlowEntryPoint.MoveTabToGroup -> {
                    TabGroupFlowDestination.MoveToTabGroup(tabId = tabGroupFlowEntryPoint.tabId)
                }
                is TabGroupFlowEntryPoint.EditGroup -> {
                    TabGroupFlowDestination.EditTabGroup
                }
                is TabGroupFlowEntryPoint.ViewGroup -> {
                    requireComponents.tabDataCoordinator.tabsSnapshot.value
                        ?.toTabStorageUpdate()
                        ?.tabGroups
                        ?.find { it.id == tabGroupFlowEntryPoint.groupId }
                        ?.let { TabGroupFlowDestination.ExpandedTabGroup(group = it) }
                }
            }
        return listOfNotNull(TabGroupFlowDestination.Root, destination)
    }
}
