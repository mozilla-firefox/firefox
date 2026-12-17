/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabgroups

import org.mozilla.fenix.GleanMetrics.Metrics
import org.mozilla.fenix.GleanMetrics.TabsTray
import org.mozilla.fenix.components.metrics.MetricsUtils.TabGroupAccessPoint
import org.mozilla.fenix.tabstray.data.TabGroupTheme
import org.mozilla.fenix.tabstray.data.TabsTrayItem
import org.mozilla.fenix.tabstray.redux.state.TabGroupFormState

/**
 * Class that handles Telemetry for the TabGroups feature.
 *
 * @param tabGroupAccessPoint - [TabGroupAccessPoint] where TabGroups feature was accessed
 */
class TabGroupTelemetry(private val tabGroupAccessPoint: TabGroupAccessPoint) {
    /**
     * Context interface wrapper that allows different state objects to serve as the context for invoking TabGroup
     * telemetry actions.
     */
    interface TabGroupTelemetryContext {
        val groups: List<TabsTrayItem.TabGroup>
        val formState: TabGroupFormState?
    }

    /**
     * Records a TabGroup save action.
     *
     * @param context: [TabGroupTelemetryContext] context object
     */
    fun recordSaveClicked(context: TabGroupTelemetryContext) {
        val formState = context.formState ?: return
        if (formState.inEditState) {
            val originalGroup = context.groups.find { it.id == formState.tabGroupId }
            if (originalGroup != null && originalGroup.title != formState.name) {
                TabsTray.tabGroupNameChanged.record(
                    TabsTray.TabGroupNameChangedExtra(accessPoint = tabGroupAccessPoint.telemetryId)
                )
            }
        } else {
            TabsTray.tabGroupCreated.record(
                TabsTray.TabGroupCreatedExtra(accessPoint = tabGroupAccessPoint.telemetryId)
            )
            TabsTray.tabGroupNamed.record(TabsTray.TabGroupNamedExtra(accessPoint = tabGroupAccessPoint.telemetryId))
        }
    }

    /**
     * Records a TabGroup theme change action.
     *
     * @param context: [TabGroupTelemetryContext] context object
     * @param theme: [TabGroupTheme] being recorded
     */
    fun recordThemeChanged(context: TabGroupTelemetryContext, theme: TabGroupTheme) {
        val formState = context.formState ?: return
        if (formState.inEditState) {
            TabsTray.tabGroupColorChanged.record(
                TabsTray.TabGroupColorChangedExtra(
                    tabGroupColorChanged = theme.name,
                    accessPoint = tabGroupAccessPoint.telemetryId,
                )
            )
        } else {
            TabsTray.tabGroupColorAssigned.record(
                TabsTray.TabGroupColorAssignedExtra(color = theme.name, accessPoint = tabGroupAccessPoint.telemetryId)
            )
        }
    }

    /**
     * Records a tab added to a group.
     *
     * @param tabCount: Number of tabs being added
     */
    fun recordTabAddedToGroup(tabCount: Int) {
        TabsTray.tabAddedToGroup.record(
            TabsTray.TabAddedToGroupExtra(tabCount = tabCount, accessPoint = tabGroupAccessPoint.telemetryId)
        )
    }

    /**
     * Records a tab moved to a group
     *
     * @param tabCount: Number of tabs being moved
     */
    fun recordTabMovedToGroup(tabCount: Int) {
        TabsTray.tabMovedToGroup.record(
            TabsTray.TabMovedToGroupExtra(tabCount = tabCount, accessPoint = tabGroupAccessPoint.telemetryId)
        )
    }

    /**
     * Records the [TabsTray.tabGroupCreated] event and the creation mode counter, both for this access point. Use
     * [recordCreatedFromMenu] alone when the event is recorded elsewhere, such as when the form is saved.
     */
    fun recordGroupCreatedWithMode() {
        TabsTray.tabGroupCreated.record(TabsTray.TabGroupCreatedExtra(accessPoint = tabGroupAccessPoint.telemetryId))
        recordCreatedFromMenu()
    }

    /** Records a TabGroup creation from a menu. */
    fun recordCreatedFromMenu() {
        val label =
            when (tabGroupAccessPoint) {
                TabGroupAccessPoint.TABS_TRAY -> CreationMode.TAB_MENU.telemetryId
                TabGroupAccessPoint.BROWSER_MENU -> CreationMode.BROWSER_MENU.telemetryId
                TabGroupAccessPoint.CONTEXTUAL_MENU -> CreationMode.CONTEXTUAL_MENU.telemetryId
                TabGroupAccessPoint.GROUP_STRIP -> CreationMode.GROUP_STRIP.telemetryId
            }
        Metrics.tabGroupCreationMode[label].add()
    }

    /** Records a TabGroup creation from a Floating Action Button. */
    fun recordCreatedFromFab() {
        Metrics.tabGroupCreationMode[CreationMode.FAB.telemetryId].add()
    }

    /** Records a TabGroup creation from a Drag and Drop action. */
    fun recordCreatedFromDragAndDrop() {
        Metrics.tabGroupCreationMode[CreationMode.DRAG_AND_DROP.telemetryId].add()
    }

    /**
     * Enum class documenting the different modes that can be recorded for a tab group's creation.
     *
     * @property telemetryId String id recorded to telemetry.
     */
    enum class CreationMode(val telemetryId: String) {
        TAB_MENU("menu"), // Note: ID is correct, this shipped as "menu" in original launch
        BROWSER_MENU("browser_menu"),
        FAB("fab"),
        DRAG_AND_DROP("drag_and_drop"),
        CONTEXTUAL_MENU("contextual_menu"),
        GROUP_STRIP("group_strip"),
    }
}
