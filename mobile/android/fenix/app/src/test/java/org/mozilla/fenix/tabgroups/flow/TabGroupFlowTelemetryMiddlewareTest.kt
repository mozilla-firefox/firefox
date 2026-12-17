/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabgroups.flow

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import mozilla.components.support.test.robolectric.testContext
import org.junit.Rule
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.TabsTray
import org.mozilla.fenix.components.metrics.MetricsUtils.TabGroupAccessPoint
import org.mozilla.fenix.helpers.FenixGleanTestRule
import org.mozilla.fenix.tabstray.data.createTab
import org.mozilla.fenix.tabstray.data.createTabGroup
import org.mozilla.fenix.tabstray.redux.action.TabGroupAction
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class TabGroupFlowTelemetryMiddlewareTest {
    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    private val store =
        TabGroupFlowStore(
            initialState =
                TabGroupFlowState(
                    entryPoint = TabGroupFlowEntryPoint.MoveTabToGroup(tabId = "123"),
                    groups = listOf(createTabGroup(id = "source", tabs = listOf(createTab("mozilla.org", id = "123")))),
                ),
            middlewares = listOf(TabGroupFlowTelemetryMiddleware(TabGroupAccessPoint.BROWSER_MENU)),
        )

    @Test
    fun `WHEN moving the last tab and deleting its group is confirmed THEN a tab moved to group event is recorded`() {
        store.dispatch(
            TabGroupAction.MoveTabAndDeleteGroupConfirmed(
                sourceGroupId = "source",
                destinationGroupId = "destination",
                destinationGroupTitle = "Work",
            )
        )

        val event = TabsTray.tabMovedToGroup.testGetValue()!!.single()
        assertEquals("1", event.extra?.get("tab_count"))
        assertEquals("browser_menu", event.extra?.get("access_point"))
        assertNull(TabsTray.tabAddedToGroup.testGetValue())
    }

    @Test
    fun `GIVEN the tab is not the last in its group WHEN an existing group is selected THEN a tab moved to group event is recorded`() {
        val storeWithTwoTabs =
            TabGroupFlowStore(
                initialState =
                    TabGroupFlowState(
                        entryPoint = TabGroupFlowEntryPoint.MoveTabToGroup(tabId = "123"),
                        groups =
                            listOf(
                                createTabGroup(
                                    id = "source",
                                    tabs = listOf(createTab("mozilla.org", id = "123"), createTab("a.org", id = "456")),
                                )
                            ),
                    ),
                middlewares = listOf(TabGroupFlowTelemetryMiddleware(TabGroupAccessPoint.BROWSER_MENU)),
            )

        storeWithTwoTabs.dispatch(
            TabGroupAction.ExistingGroupSelectedForMove(tabId = "123", groupId = "destination", groupTitle = "Work")
        )

        val event = TabsTray.tabMovedToGroup.testGetValue()!!.single()
        assertEquals("1", event.extra?.get("tab_count"))
        assertNull(TabsTray.tabAddedToGroup.testGetValue())
    }

    @Test
    fun `GIVEN the tab is the last in its group WHEN an existing group is selected and the dialog canceled THEN no tab moved to group event is recorded`() {
        store.dispatch(
            TabGroupAction.ExistingGroupSelectedForMove(tabId = "123", groupId = "destination", groupTitle = "Work")
        )
        store.dispatch(TabGroupAction.MoveTabAndDeleteGroupCanceled)

        assertNull(TabsTray.tabMovedToGroup.testGetValue())
        assertNull(TabsTray.tabAddedToGroup.testGetValue())
    }

    @Test
    fun `GIVEN the move to group flow WHEN a tab is moved to a new group THEN a tab moved to group event is recorded`() {
        store.dispatch(TabGroupAction.TabAddedToNewTabGroup(tabId = "123"))

        val event = TabsTray.tabMovedToGroup.testGetValue()!!.single()
        assertEquals("1", event.extra?.get("tab_count"))
        assertEquals("browser_menu", event.extra?.get("access_point"))
        assertNull(TabsTray.tabAddedToGroup.testGetValue())
    }

    @Test
    fun `GIVEN the add to group flow WHEN a tab is added to a new group THEN a tab added to group event is recorded`() {
        val addStore =
            TabGroupFlowStore(
                initialState =
                    TabGroupFlowState(
                        entryPoint = TabGroupFlowEntryPoint.AddTabToGroup(tabId = "123"),
                        groups = emptyList(),
                    ),
                middlewares = listOf(TabGroupFlowTelemetryMiddleware(TabGroupAccessPoint.BROWSER_MENU)),
            )

        addStore.dispatch(TabGroupAction.TabAddedToNewTabGroup(tabId = "123"))

        val event = TabsTray.tabAddedToGroup.testGetValue()!!.single()
        assertEquals("1", event.extra?.get("tab_count"))
        assertEquals("browser_menu", event.extra?.get("access_point"))
        assertNull(TabsTray.tabMovedToGroup.testGetValue())
    }

    @Test
    fun `GIVEN a middleware created for the group strip WHEN a tab is added THEN the group strip access point is recorded`() {
        val stripStore =
            TabGroupFlowStore(
                initialState =
                    TabGroupFlowState(
                        entryPoint =
                            TabGroupFlowEntryPoint.ViewGroup(
                                groupId = "source",
                                accessPoint = TabGroupAccessPoint.GROUP_STRIP,
                            ),
                        groups = listOf(createTabGroup(id = "source")),
                    ),
                middlewares = listOf(TabGroupFlowTelemetryMiddleware(TabGroupAccessPoint.GROUP_STRIP)),
            )

        stripStore.dispatch(TabGroupAction.TabAddedToNewTabGroup(tabId = "123"))

        val event = TabsTray.tabAddedToGroup.testGetValue()!!.single()
        assertEquals("group_strip", event.extra?.get("access_point"))
    }
}
