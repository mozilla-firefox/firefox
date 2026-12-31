/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabgroups.strip

import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import mozilla.components.compose.base.theme.Theme
import mozilla.components.compose.base.utils.LocalUnderTest
import mozilla.components.concept.engine.utils.ABOUT_HOME_URL
import mozilla.components.support.test.robolectric.testContext
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.tabgroups.TabGroupsTestTag
import org.mozilla.fenix.tabgroups.strip.redux.TabGroupsStripState
import org.mozilla.fenix.theme.FirefoxTheme

@RunWith(AndroidJUnit4::class)
class TabGroupsStripContentTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val itemSize = 32.dp
    private val itemSpacing = 24.dp
    private val startPadding = 8.dp
    private val endPadding = 0.dp
    private val expandButtonWidth = 24.dp

    private val state =
        TabGroupsStripState.TabGroupStripVisible(
            groupId = "group",
            groupTitle = "Group",
            tabs =
                listOf("1", "2", "3").map { id ->
                    TabGroupsStripState.Tab(
                        id = id,
                        url = "https://example.com/$id",
                        title = "Tab $id",
                        isFocused = id == "1",
                    )
                },
        )

    @Test
    fun `WHEN rendered THEN a favicon circle is shown for each tab`() {
        setContent {
            TabGroupsStripContent(
                state = state,
                listState = rememberLazyListState(),
                onTabClick = {},
                onAddTabClick = {},
                onExpandGroupClick = {},
            )
        }

        composeTestRule.onAllNodesWithTag(TabGroupsTestTag.TAB_GROUPS_STRIP_TAB).assertCountEquals(state.tabs.size)
    }

    @Test
    fun `WHEN a favicon circle is tapped THEN onTabClick is invoked with its tab id`() {
        var clickedId: String? = null
        setContent {
            TabGroupsStripContent(
                state = state,
                listState = rememberLazyListState(),
                onTabClick = { clickedId = it },
                onAddTabClick = {},
                onExpandGroupClick = {},
            )
        }

        composeTestRule.onAllNodesWithTag(TabGroupsTestTag.TAB_GROUPS_STRIP_TAB).onFirst().performClick()

        assertEquals("1", clickedId)
    }

    @Test
    fun `WHEN rendered THEN each favicon circle is a button labeled with its tab`() {
        setContent {
            TabGroupsStripContent(
                state = state,
                listState = rememberLazyListState(),
                onTabClick = {},
                onAddTabClick = {},
                onExpandGroupClick = {},
            )
        }

        state.tabs.forEach { tab ->
            composeTestRule
                .onNodeWithContentDescription(tabLabel(tab.title))
                .assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
        }
    }

    @Test
    fun `WHEN rendered THEN only the focused tab's favicon circle is selected`() {
        setContent {
            TabGroupsStripContent(
                state = state,
                listState = rememberLazyListState(),
                onTabClick = {},
                onAddTabClick = {},
                onExpandGroupClick = {},
            )
        }

        state.tabs.forEach { tab ->
            composeTestRule
                .onNodeWithContentDescription(tabLabel(tab.title))
                .assert(SemanticsMatcher.expectValue(SemanticsProperties.Selected, tab.isFocused))
        }
    }

    @Test
    fun `WHEN rendered THEN each favicon circle reports its position in a single row of tabs`() {
        setContent {
            TabGroupsStripContent(
                state = state,
                listState = rememberLazyListState(),
                onTabClick = {},
                onAddTabClick = {},
                onExpandGroupClick = {},
            )
        }

        state.tabs.forEachIndexed { index, tab ->
            val itemInfo =
                composeTestRule
                    .onNodeWithContentDescription(tabLabel(tab.title))
                    .fetchSemanticsNode()
                    .config[SemanticsProperties.CollectionItemInfo]
            assertEquals(0, itemInfo.rowIndex)
            assertEquals(index, itemInfo.columnIndex)
        }
    }

    @Test
    fun `WHEN rendered THEN the favicons form one row sized to the group's tabs`() {
        setContent {
            TabGroupsStripContent(
                state = state,
                listState = rememberLazyListState(),
                onTabClick = {},
                onAddTabClick = {},
                onExpandGroupClick = {},
            )
        }

        val collectionInfo =
            composeTestRule
                .onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo))
                .fetchSemanticsNode()
                .config[SemanticsProperties.CollectionInfo]
        assertEquals(1, collectionInfo.rowCount)
        assertEquals(state.tabs.size, collectionInfo.columnCount)
    }

    private fun tabLabel(title: String) =
        testContext.getString(R.string.tab_groups_strip_tab_content_description, title)

    @Test
    fun `WHEN rendered THEN the add tab and expand buttons are shown`() {
        setContent {
            TabGroupsStripContent(
                state = state,
                listState = rememberLazyListState(),
                onTabClick = {},
                onAddTabClick = {},
                onExpandGroupClick = {},
            )
        }

        composeTestRule.onNodeWithTag(TabGroupsTestTag.TAB_GROUPS_STRIP_ADD_BUTTON).assertExists()
        composeTestRule.onNodeWithTag(TabGroupsTestTag.TAB_GROUPS_STRIP_EXPAND_BUTTON).assertExists()
    }

    @Test
    fun `GIVEN showAddButton is false WHEN rendered THEN the add tab button is hidden and the expand button is shown`() {
        setContent {
            TabGroupsStripContent(
                state = state,
                listState = rememberLazyListState(),
                onTabClick = {},
                onAddTabClick = {},
                onExpandGroupClick = {},
                showAddButton = false,
            )
        }

        composeTestRule.onNodeWithTag(TabGroupsTestTag.TAB_GROUPS_STRIP_ADD_BUTTON).assertDoesNotExist()
        composeTestRule.onNodeWithTag(TabGroupsTestTag.TAB_GROUPS_STRIP_EXPAND_BUTTON).assertExists()
    }

    @Test
    fun `WHEN the add tab button is tapped THEN onAddTabClick is invoked`() {
        var addClicked = false
        setContent {
            TabGroupsStripContent(
                state = state,
                listState = rememberLazyListState(),
                onTabClick = {},
                onAddTabClick = { addClicked = true },
                onExpandGroupClick = {},
            )
        }

        composeTestRule.onNodeWithTag(TabGroupsTestTag.TAB_GROUPS_STRIP_ADD_BUTTON).performClick()

        assertTrue(addClicked)
    }

    @Test
    fun `WHEN the expand button is tapped THEN onExpandGroupClick is invoked`() {
        var expandClicked = false
        setContent {
            TabGroupsStripContent(
                state = state,
                listState = rememberLazyListState(),
                onTabClick = {},
                onAddTabClick = {},
                onExpandGroupClick = { expandClicked = true },
            )
        }

        composeTestRule.onNodeWithTag(TabGroupsTestTag.TAB_GROUPS_STRIP_EXPAND_BUTTON).performClick()

        assertTrue(expandClicked)
    }

    @Test
    fun `WHEN there are enough tabs to overflow THEN the add tab and expand buttons are still shown`() {
        val overflowingTabCount = 15
        val overflowingState =
            TabGroupsStripState.TabGroupStripVisible(
                groupId = "group",
                groupTitle = "Group",
                tabs =
                    List(overflowingTabCount) { index ->
                        TabGroupsStripState.Tab(
                            id = "$index",
                            url = "https://example.com/$index",
                            title = "Tab $index",
                            isFocused = index == 0,
                        )
                    },
            )

        setContent {
            TabGroupsStripContent(
                state = overflowingState,
                listState = rememberLazyListState(),
                onTabClick = {},
                onAddTabClick = {},
                onExpandGroupClick = {},
            )
        }

        composeTestRule.onNodeWithTag(TabGroupsTestTag.TAB_GROUPS_STRIP_ADD_BUTTON).assertExists()
        composeTestRule.onNodeWithTag(TabGroupsTestTag.TAB_GROUPS_STRIP_EXPAND_BUTTON).assertExists()
    }

    @Test
    fun `WHEN there are no tabs THEN the strip does not overflow`() {
        assertFalse(
            areTabsOverflowing(
                tabCount = 0,
                availableWidth = 400.dp,
                itemSize = itemSize,
                itemSpacing = itemSpacing,
                startPadding = startPadding,
                endPadding = endPadding,
                expandButtonWidth = expandButtonWidth,
            )
        )
    }

    @Test
    fun `WHEN the tabs fit within the available width THEN the strip does not overflow`() {
        assertFalse(
            areTabsOverflowing(
                tabCount = 3,
                availableWidth = 400.dp,
                itemSize = itemSize,
                itemSpacing = itemSpacing,
                startPadding = startPadding,
                endPadding = endPadding,
                expandButtonWidth = expandButtonWidth,
            )
        )
    }

    @Test
    fun `WHEN the tabs exceed the available width THEN the strip overflows`() {
        assertTrue(
            areTabsOverflowing(
                tabCount = 20,
                availableWidth = 400.dp,
                itemSize = itemSize,
                itemSpacing = itemSpacing,
                startPadding = startPadding,
                endPadding = endPadding,
                expandButtonWidth = expandButtonWidth,
            )
        )
    }

    @Test
    fun `GIVEN a homepage tab WHEN rendered THEN the app icon is shown for it`() {
        val homepageState =
            TabGroupsStripState.TabGroupStripVisible(
                groupId = "group",
                groupTitle = "Group",
                tabs =
                    listOf(
                        TabGroupsStripState.Tab(
                            id = "1",
                            url = ABOUT_HOME_URL,
                            title = "Homepage",
                            isFocused = true,
                        )
                    ),
            )

        setContent {
            TabGroupsStripContent(
                state = homepageState,
                listState = rememberLazyListState(),
                onTabClick = {},
                onAddTabClick = {},
                onExpandGroupClick = {},
            )
        }

        composeTestRule
            .onNodeWithTag(TabGroupsTestTag.TAB_GROUPS_STRIP_TAB_APP_ICON, useUnmergedTree = true)
            .assertExists()
    }

    private fun setContent(content: @Composable () -> Unit) {
        composeTestRule.setContent {
            CompositionLocalProvider(LocalUnderTest provides true) {
                FirefoxTheme(theme = Theme.Light) {
                    content()
                }
            }
        }
    }
}
