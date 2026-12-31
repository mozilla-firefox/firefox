/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.customize

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import androidx.compose.ui.unit.width
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.text.Text
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.menu.R
import mozilla.components.compose.menu.data.CustomizableMenuItem
import mozilla.components.compose.menu.data.MenuItemTitle
import mozilla.components.compose.menu.data.StandardMenuItem
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction
import mozilla.components.compose.menu.store.CustomizableMenuItemsAction.PreviewClicked
import mozilla.components.compose.menu.store.CustomizableMenuItemsState
import mozilla.components.compose.menu.store.CustomizableMenuItemsStore
import mozilla.components.compose.menu.ui.MenuItemIconRes
import mozilla.components.lib.state.Middleware
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class EditMenuGridItemsContentTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val dragToReorder = testContext.getString(R.string.mozac_menu_customize_drag_items_to_reorder)
    private val hiddenItemsTitle = testContext.getString(R.string.mozac_menu_customize_hidden_items)
    private val dragToHide = testContext.getString(R.string.mozac_menu_customize_drag_items_to_hide)
    private val preview = testContext.getString(R.string.mozac_menu_customize_preview)

    @Test
    fun `GIVEN an item without an icon THEN it is not shown and the others share the row without it`() {
        val withoutIcon =
            CustomizableMenuItem(
                id = "No icon",
                item = StandardMenuItem(title = MenuItemTitle(Text.String("No icon"))),
            )
        setContent(CustomizableMenuItemsState(items = listOf(item("A"), withoutIcon, item("B"))))

        pillOf("No icon").assertDoesNotExist()
        val aBounds = pillOf("A").getUnclippedBoundsInRoot()
        val bBounds = pillOf("B").getUnclippedBoundsInRoot()
        assertEquals(8f, (bBounds.left - aBounds.right).value, 1f)
    }

    @Test
    fun `GIVEN shown and hidden items THEN the shown ones share a row below the drag bar and the hidden ones a row below the hidden items title`() {
        setContent(
            CustomizableMenuItemsState(
                items = listOf(item("A"), item("B"), item("C")),
                hiddenItems = listOf(item("D"), item("E")),
            )
        )

        val dragBarBounds = composeTestRule.onNodeWithText(dragToReorder).getUnclippedBoundsInRoot()
        val shownBounds = listOf("A", "B", "C").map { pillOf(it).getUnclippedBoundsInRoot() }
        val titleBounds = composeTestRule.onNodeWithText(hiddenItemsTitle).getUnclippedBoundsInRoot()
        val hiddenBounds = listOf("D", "E").map { pillOf(it).getUnclippedBoundsInRoot() }
        listOf(shownBounds, hiddenBounds).forEach { row ->
            row.forEach {
                assertEquals(row.first().top, it.top)
                assertEquals(row.first().width.value, it.width.value, 1f)
            }
            assertTrue(row.zipWithNext().all { (before, after) -> before.right < after.left })
        }
        assertEquals(shownBounds.first().left, hiddenBounds.first().left)
        assertEquals(shownBounds.last().right.value, hiddenBounds.last().right.value, 1f)
        assertTrue(dragBarBounds.bottom <= shownBounds.first().top)
        assertTrue(shownBounds.first().bottom <= titleBounds.top)
        assertTrue(titleBounds.bottom <= hiddenBounds.first().top)
    }

    @Test
    fun `GIVEN no hidden items THEN the area to hide items is shown`() {
        setContent(CustomizableMenuItemsState(items = listOf(item("A"))))

        composeTestRule.onNodeWithText(dragToHide).assertIsDisplayed()
    }

    @Test
    fun `GIVEN hidden items THEN the area to hide items is not shown`() {
        setContent(CustomizableMenuItemsState(items = listOf(item("A")), hiddenItems = listOf(item("B"))))

        composeTestRule.onNodeWithText(dragToHide).assertDoesNotExist()
    }

    @Test
    fun `GIVEN titles are shown THEN each item shows its title`() {
        setContent(CustomizableMenuItemsState(items = listOf(item("A")), hiddenItems = listOf(item("B"))))

        captionOf("A").assertIsDisplayed()
        captionOf("B").assertIsDisplayed()
    }

    @Test
    fun `GIVEN titles are not shown THEN each item has its title only as content description`() {
        setContent(
            CustomizableMenuItemsState(items = listOf(item("A")), hiddenItems = listOf(item("B"))),
            showTitles = false,
        )

        captionOf("A").assertDoesNotExist()
        captionOf("B").assertDoesNotExist()
        pillOf("A").assertIsDisplayed()
        pillOf("B").assertIsDisplayed()
    }

    @Test
    fun `GIVEN titles are shown THEN each item is 68dp tall`() {
        setContent(CustomizableMenuItemsState(items = listOf(item("A")), hiddenItems = listOf(item("B"))))

        pillOf("A").assertHeightIsEqualTo(68.dp)
        pillOf("B").assertHeightIsEqualTo(68.dp)
    }

    @Test
    fun `GIVEN titles are not shown THEN each item is 48dp tall`() {
        setContent(
            CustomizableMenuItemsState(items = listOf(item("A")), hiddenItems = listOf(item("B"))),
            showTitles = false,
        )

        pillOf("A").assertHeightIsEqualTo(48.dp)
        pillOf("B").assertHeightIsEqualTo(48.dp)
    }

    @Test
    fun `GIVEN a title too long for its item THEN it is one line ending with an ellipsis`() {
        setContent(CustomizableMenuItemsState(items = listOf(item(LONG_TITLE), item("B"), item("C"), item("D"))))

        val layout = captionLayoutOf(LONG_TITLE)
        assertEquals(1, layout.lineCount)
        assertTrue(layout.isLineEllipsized(0))
        pillOf(LONG_TITLE).assertHeightIsEqualTo(68.dp)
    }

    @Test
    fun `GIVEN twice the default font size THEN an item with a title is taller and its title fits inside`() {
        setContent(CustomizableMenuItemsState(items = listOf(item("A"))), fontScale = 2f)

        val pillBounds = pillOf("A").getUnclippedBoundsInRoot()
        val captionBounds = captionOf("A").getUnclippedBoundsInRoot()
        assertTrue(pillBounds.height > 68.dp)
        assertTrue(captionBounds.top >= pillBounds.top)
        assertTrue(captionBounds.bottom <= pillBounds.bottom)
        assertTrue(!captionLayoutOf("A").didOverflowHeight)
    }

    @Test
    fun `WHEN the user taps preview THEN tell the store`() {
        val actions = mutableListOf<CustomizableMenuItemsAction>()
        setContent(CustomizableMenuItemsState(items = listOf(item("A"))), middleware = listOf(capturing(actions)))

        composeTestRule.onNodeWithText(preview).performClick()

        assertTrue(PreviewClicked in actions)
    }

    @Test
    fun `GIVEN no items yet THEN the drag bar, the hidden items title and the area to hide items are not shown`() {
        setContent(CustomizableMenuItemsState())

        composeTestRule.onNodeWithText(dragToReorder).assertDoesNotExist()
        composeTestRule.onNodeWithText(hiddenItemsTitle).assertDoesNotExist()
        composeTestRule.onNodeWithText(dragToHide).assertDoesNotExist()
    }

    private fun setContent(
        state: CustomizableMenuItemsState,
        showTitles: Boolean = true,
        fontScale: Float = 1f,
        middleware: List<Middleware<CustomizableMenuItemsState, CustomizableMenuItemsAction>> = emptyList(),
    ) {
        val store = CustomizableMenuItemsStore(initialState = state, middleware = middleware)
        composeTestRule.setContent {
            AcornTheme {
                val density = Density(LocalDensity.current.density, fontScale)
                CompositionLocalProvider(LocalDensity provides density) {
                    EditMenuGridItemsContent(store = store, showTitles = showTitles)
                }
            }
        }
    }

    private fun capturing(
        actions: MutableList<CustomizableMenuItemsAction>
    ): Middleware<CustomizableMenuItemsState, CustomizableMenuItemsAction> = { _, next, action ->
        actions.add(action)
        next(action)
    }

    /** The item with [name], which is its title or its content description. */
    private fun pillOf(name: String) =
        composeTestRule.onNode(
            SemanticsMatcher("Pill of $name") { node ->
                val descriptions = node.config.getOrNull(SemanticsProperties.ContentDescription).orEmpty()
                val texts = node.config.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text }
                (descriptions + texts).any { it == name || it.startsWith("$name. ") }
            }
        )

    private fun captionOf(name: String) = composeTestRule.onNodeWithText(name, useUnmergedTree = true)

    private fun captionLayoutOf(name: String): TextLayoutResult {
        val results = mutableListOf<TextLayoutResult>()
        captionOf(name).performSemanticsAction(SemanticsActions.GetTextLayoutResult) { assertTrue(it(results)) }
        return results.single()
    }

    private fun item(title: String) =
        CustomizableMenuItem(
            id = title,
            item =
                StandardMenuItem(
                    title = MenuItemTitle(Text.String(title)),
                    icon = MenuItemIconRes(iconsR.drawable.mozac_ic_settings_24),
                ),
        )

    private companion object {
        const val LONG_TITLE = "A title much too long for its item"
    }
}
