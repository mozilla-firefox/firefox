/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui

import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.text.Text
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.menu.store.MenuEvent
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
class MenuGridItemTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val events = mutableListOf<MenuEvent>()

    @Test
    fun `GIVEN an item with a click event WHEN clicking it THEN dispatch that event`() {
        setItem(onClickEvent = Clicked)

        composeTestRule.onNodeWithText(TITLE).assertHasClickAction().performClick()

        assertEquals(listOf<MenuEvent>(Clicked), events)
    }

    @Test
    fun `GIVEN an item with a click event THEN announce it as a button`() {
        setItem(onClickEvent = Clicked)

        composeTestRule
            .onNodeWithText(TITLE)
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
    }

    @Test
    fun `GIVEN an item with a long click event WHEN long clicking it THEN dispatch that event`() {
        setItem(onClickEvent = Clicked, onLongClickEvent = LongClicked)

        composeTestRule.onNodeWithText(TITLE).performTouchInput { longClick() }

        assertEquals(listOf<MenuEvent>(LongClicked), events)
    }

    @Test
    fun `GIVEN an item with only a long click event THEN announce it as a button`() {
        setItem(onClickEvent = null, onLongClickEvent = LongClicked)

        composeTestRule
            .onNodeWithText(TITLE)
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
    }

    @Test
    fun `GIVEN an item with only a long click event WHEN clicking it THEN dispatch nothing`() {
        setItem(onClickEvent = null, onLongClickEvent = LongClicked)

        composeTestRule.onNodeWithText(TITLE).performClick()

        assertTrue(events.isEmpty())
    }

    @Test
    fun `GIVEN an item with only a long click event WHEN long clicking it THEN dispatch that event`() {
        setItem(onClickEvent = null, onLongClickEvent = LongClicked)

        composeTestRule.onNodeWithText(TITLE).performTouchInput { longClick() }

        assertEquals(listOf<MenuEvent>(LongClicked), events)
    }

    @Test
    fun `GIVEN an item without click or long click events THEN it cannot be clicked and is not announced as a button`() {
        setItem(onClickEvent = null)

        composeTestRule
            .onNodeWithText(TITLE)
            .assertHasNoClickAction()
            .assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.Role))
    }

    @Test
    fun `GIVEN an item without click or long click events WHEN clicking it THEN dispatch nothing`() {
        setItem(onClickEvent = null)

        composeTestRule.onNodeWithText(TITLE).performClick()

        assertTrue(events.isEmpty())
    }

    @Test
    fun `GIVEN a disabled item with a click event WHEN clicking it THEN dispatch nothing`() {
        setItem(onClickEvent = Clicked, state = MenuItemState.DISABLED)

        composeTestRule.onNodeWithText(TITLE).performClick()

        assertTrue(events.isEmpty())
    }

    @Test
    fun `GIVEN a disabled item with a long click event WHEN long clicking it THEN dispatch nothing`() {
        setItem(onClickEvent = Clicked, onLongClickEvent = LongClicked, state = MenuItemState.DISABLED)

        composeTestRule.onNodeWithText(TITLE).performTouchInput { longClick() }

        assertTrue(events.isEmpty())
    }

    @Test
    fun `GIVEN an active item with a click event WHEN clicking it THEN dispatch that event`() {
        setItem(onClickEvent = Clicked, state = MenuItemState.ACTIVE)

        composeTestRule.onNodeWithText(TITLE).assertHasClickAction().performClick()

        assertEquals(listOf<MenuEvent>(Clicked), events)
    }

    @Test
    fun `GIVEN an active item THEN icon container color is surfaceBright`() {
        composeTestRule.setContent {
            AcornTheme {
                assertEquals(
                    MaterialTheme.colorScheme.surfaceBright,
                    MenuItemState.ACTIVE.iconContainerColor,
                )
                assertEquals(
                    Color.Transparent,
                    MenuItemState.DEFAULT.iconContainerColor,
                )
                assertEquals(
                    Color.Transparent,
                    MenuItemState.DISABLED.iconContainerColor,
                )
                assertEquals(
                    Color.Transparent,
                    MenuItemState.WARNING.iconContainerColor,
                )
            }
        }
    }

    @Test
    fun `GIVEN an item in its container without a title THEN it is as tall as its icon circle`() {
        setItem(title = null, showContainer = true)

        composeTestRule.onNodeWithTag(ITEM_TAG).assertHeightIsEqualTo(48.dp)
    }

    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun `GIVEN an item in its container with a single line title THEN it is 68dp tall`() {
        setItem(showContainer = true, singleLineTitle = true)

        composeTestRule.onNodeWithTag(ITEM_TAG).assertHeightIsEqualTo(68.dp)
    }

    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun `GIVEN a title longer than the item and kept to a single line THEN it is one line ending with an ellipsis`() {
        setItem(title = Text.String(LONG_TITLE), modifier = Modifier.width(NARROW_WIDTH), singleLineTitle = true)

        val layout = titleLayout()
        assertEquals(1, layout.lineCount)
        assertTrue(layout.isLineEllipsized(0))
    }

    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun `GIVEN a title longer than the item and not kept to a single line THEN it wraps to two lines`() {
        setItem(title = Text.String(LONG_TITLE), modifier = Modifier.width(NARROW_WIDTH))

        val layout = titleLayout()
        assertEquals(2, layout.lineCount)
        assertFalse(layout.isLineEllipsized(1))
    }

    private fun titleLayout(): TextLayoutResult {
        val results = mutableListOf<TextLayoutResult>()
        composeTestRule.onNodeWithText(LONG_TITLE, useUnmergedTree = true).performSemanticsAction(
            SemanticsActions.GetTextLayoutResult
        ) {
            assertTrue(it(results))
        }
        return results.single()
    }

    private fun setItem(
        onClickEvent: MenuEvent? = null,
        onLongClickEvent: MenuEvent? = null,
        state: MenuItemState = MenuItemState.DEFAULT,
        title: Text? = Text.String(TITLE),
        showContainer: Boolean = false,
        modifier: Modifier = Modifier,
        singleLineTitle: Boolean = false,
    ) {
        composeTestRule.setContent {
            AcornTheme {
                MenuGridItem(
                    title = title,
                    icon = MenuItemIconRes(iconsR.drawable.mozac_ic_settings_24),
                    onClickEvent = onClickEvent,
                    onInteraction = { events += it },
                    modifier = modifier.testTag(ITEM_TAG),
                    contentDescription = null,
                    state = state,
                    onLongClickEvent = onLongClickEvent,
                    showContainer = showContainer,
                    singleLineTitle = singleLineTitle,
                )
            }
        }
    }

    private data object Clicked : MenuEvent

    private data object LongClicked : MenuEvent

    private companion object {
        const val TITLE = "Item"
        const val LONG_TITLE = "Manage all of the extensions"
        const val ITEM_TAG = "menuGridItem"
        val NARROW_WIDTH = 70.dp
    }
}
