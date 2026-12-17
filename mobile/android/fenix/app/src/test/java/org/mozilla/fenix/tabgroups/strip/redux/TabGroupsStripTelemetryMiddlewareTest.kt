/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabgroups.strip.redux

import kotlin.test.assertEquals
import kotlin.test.assertNull
import mozilla.components.support.test.robolectric.testContext
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.TabsTray
import org.mozilla.fenix.components.metrics.MetricsUtils.TabGroupAccessPoint
import org.mozilla.fenix.helpers.FenixGleanTestRule
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class) // for gleanTestRule
class TabGroupsStripTelemetryMiddlewareTest {
    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    private var homepageAsNewTabEnabled = true

    @Test
    fun `GIVEN HNT is enabled and in a group WHEN AddTabClicked is dispatched THEN tab added to group is recorded`() {
        val store = buildStore(TabGroupsStripState.TabGroupStripVisible(groupId = "group", groupTitle = "Group"))

        store.dispatch(TabGroupsStripAction.AddTabClicked)

        val events = TabsTray.tabAddedToGroup.testGetValue()!!
        assertEquals(1, events.size)
        assertEquals("1", events.single().extra?.get("tab_count"))
        assertEquals("group_strip", events.single().extra?.get("access_point"))
    }

    @Test
    fun `GIVEN HNT is enabled and in a group WHEN AddTabClicked is dispatched THEN new tab is recorded`() {
        val store = buildStore(TabGroupsStripState.TabGroupStripVisible(groupId = "group", groupTitle = "Group"))

        store.dispatch(TabGroupsStripAction.AddTabClicked)

        assertEquals(1, TabsTray.tabGroupStripNewTab.testGetValue()!!.size)
    }

    @Test
    fun `GIVEN HNT is disabled WHEN AddTabClicked is dispatched THEN new tab is not recorded`() {
        homepageAsNewTabEnabled = false
        val store = buildStore(TabGroupsStripState.TabGroupStripVisible(groupId = "group", groupTitle = "Group"))

        store.dispatch(TabGroupsStripAction.AddTabClicked)

        assertNull(TabsTray.tabGroupStripNewTab.testGetValue())
    }

    @Test
    fun `WHEN an unfocused tab is clicked THEN tab clicked is recorded`() {
        val store = buildStore(visibleStateWithTabs(focusedTabId = "focused", otherTabId = "other"))

        store.dispatch(TabGroupsStripAction.TabClicked(tabId = "other"))

        assertEquals(1, TabsTray.tabGroupStripTabClicked.testGetValue()!!.size)
    }

    @Test
    fun `WHEN the already focused tab is clicked THEN tab clicked is not recorded`() {
        val store = buildStore(visibleStateWithTabs(focusedTabId = "focused", otherTabId = "other"))

        store.dispatch(TabGroupsStripAction.TabClicked(tabId = "focused"))

        assertNull(TabsTray.tabGroupStripTabClicked.testGetValue())
    }

    @Test
    fun `WHEN ExpandGroupClicked is dispatched THEN expand is recorded`() {
        val store = buildStore(TabGroupsStripState.TabGroupStripVisible(groupId = "group", groupTitle = "Group"))

        store.dispatch(TabGroupsStripAction.ExpandGroupClicked)

        assertEquals(1, TabsTray.tabGroupStripExpanded.testGetValue()!!.size)
    }

    @Test
    fun `WHEN StripScrolled is dispatched THEN scroll is recorded`() {
        val store = buildStore(TabGroupsStripState.TabGroupStripVisible(groupId = "group", groupTitle = "Group"))

        store.dispatch(TabGroupsStripAction.StripScrolled)

        assertEquals(1, TabsTray.tabGroupStripScrolled.testGetValue()!!.size)
    }

    @Test
    fun `GIVEN HNT is disabled WHEN AddTabClicked is dispatched THEN nothing is recorded`() {
        homepageAsNewTabEnabled = false
        val store = buildStore(TabGroupsStripState.TabGroupStripVisible(groupId = "group", groupTitle = "Group"))

        store.dispatch(TabGroupsStripAction.AddTabClicked)

        assertNull(TabsTray.tabAddedToGroup.testGetValue())
    }

    @Test
    fun `GIVEN not in a group WHEN AddTabClicked is dispatched THEN nothing is recorded`() {
        val store = buildStore(TabGroupsStripState.TabGroupStripHidden)

        store.dispatch(TabGroupsStripAction.AddTabClicked)

        assertNull(TabsTray.tabAddedToGroup.testGetValue())
    }

    private fun visibleStateWithTabs(focusedTabId: String, otherTabId: String) =
        TabGroupsStripState.TabGroupStripVisible(
            groupId = "group",
            groupTitle = "Group",
            tabs =
                listOf(
                    TabGroupsStripState.Tab(id = focusedTabId, url = "https://a", title = "A", isFocused = true),
                    TabGroupsStripState.Tab(id = otherTabId, url = "https://b", title = "B", isFocused = false),
                ),
        )

    private fun buildStore(initialState: TabGroupsStripState) =
        TabGroupsStripStore(
            initialState = initialState,
            middleware =
                listOf(
                    TabGroupsStripTelemetryMiddleware(
                        accessPoint = TabGroupAccessPoint.GROUP_STRIP,
                        isHomepageAsNewTabEnabled = { homepageAsNewTabEnabled },
                    )
                ),
        )
}
