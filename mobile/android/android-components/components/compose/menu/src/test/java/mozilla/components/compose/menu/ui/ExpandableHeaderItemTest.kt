/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui

import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.LocalSaveableStateRegistry
import androidx.compose.runtime.saveable.SaveableStateRegistry
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.text.Text
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.menu.data.MenuItemBadge
import mozilla.components.compose.menu.data.MenuItemTitle
import mozilla.components.compose.menu.data.StandardMenuItem
import mozilla.components.compose.menu.ui.utils.AccessibilityFocusTarget
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf

@RunWith(AndroidJUnit4::class)
class ExpandableHeaderItemTest {
    @get:Rule val composeTestRule = createComposeRule()

    private lateinit var view: View

    @Test
    fun `GIVEN a screen reader is on WHEN a header that hides itself is expanded THEN the first sub-item gets the focus once it is visible`() {
        enableTouchExploration()
        composeTestRule.mainClock.autoAdvance = false
        setHeader(hideOnExpand = true)
        val focusedNodes = recordAccessibilityFocus()

        composeTestRule.onNodeWithText(HEADER).performClick()
        composeTestRule.mainClock.advanceTimeByFrame()

        assertEquals(emptyList<String?>(), focusedNodes)

        composeTestRule.mainClock.advanceTimeBy(FEW_FRAMES_MS)

        assertEquals(listOf<String?>(FIRST_STATE), focusedNodes)

        composeTestRule.mainClock.advanceTimeBy(ANIMATION_TIME_MS)

        assertEquals(listOf<String?>(FIRST_STATE), focusedNodes)
    }

    @Test
    fun `GIVEN a screen reader is on and the first sub-item is disabled WHEN a header that hides itself is expanded THEN that sub-item gets the focus`() {
        enableTouchExploration()
        composeTestRule.mainClock.autoAdvance = false
        setHeader(hideOnExpand = true, firstState = MenuItemState.DISABLED)
        val focusedNodes = recordAccessibilityFocus()

        composeTestRule.onNodeWithText(HEADER).performClick()
        composeTestRule.mainClock.advanceTimeByFrame()

        assertEquals(emptyList<String?>(), focusedNodes)

        composeTestRule.mainClock.advanceTimeBy(FEW_FRAMES_MS)

        assertEquals(listOf<String?>(FIRST_STATE), focusedNodes)
    }

    @Test
    fun `GIVEN a screen reader is off WHEN a header that hides itself is expanded THEN no sub-item gets the focus`() {
        composeTestRule.mainClock.autoAdvance = false
        setHeader(hideOnExpand = true)
        val focusedNodes = recordAccessibilityFocus()

        composeTestRule.onNodeWithText(HEADER).performClick()
        composeTestRule.mainClock.advanceTimeByFrame()

        composeTestRule.onNodeWithText(HEADER).assertDoesNotExist()
        composeTestRule.onNodeWithText(FIRST).assert(SemanticsMatcher.keyNotDefined(AccessibilityFocusTarget))
        assertEquals(emptyList<String?>(), focusedNodes)

        composeTestRule.mainClock.advanceTimeBy(ANIMATION_TIME_MS)

        assertEquals(emptyList<String?>(), focusedNodes)
    }

    @Test
    fun `GIVEN a screen reader is on and the first sub-item stays invisible WHEN a header that hides itself is expanded THEN the focus is no longer waited for after the animation time`() {
        enableTouchExploration()
        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.setContent { Box(Modifier.alpha(0f)) { Header(hideOnExpand = true) } }
        val focusedNodes = recordAccessibilityFocus()

        composeTestRule.onNodeWithText(HEADER).performClick()
        composeTestRule.mainClock.advanceTimeByFrame()

        composeTestRule.onNodeWithText(FIRST).assert(SemanticsMatcher.expectValue(AccessibilityFocusTarget, Unit))

        composeTestRule.mainClock.advanceTimeBy(ANIMATION_TIME_MS)

        composeTestRule.onNodeWithText(FIRST).assert(SemanticsMatcher.keyNotDefined(AccessibilityFocusTarget))
        assertEquals(emptyList<String?>(), focusedNodes)
    }

    @Test
    fun `GIVEN a screen reader is on WHEN a header that stays visible is expanded THEN no sub-item gets the focus`() {
        enableTouchExploration()
        composeTestRule.mainClock.autoAdvance = false
        setHeader(hideOnExpand = false)
        val focusedNodes = recordAccessibilityFocus()

        composeTestRule.onNodeWithText(HEADER).performClick()
        composeTestRule.mainClock.advanceTimeBy(ANIMATION_TIME_MS)

        composeTestRule.onNodeWithText(HEADER).assertExists()
        assertEquals(emptyList<String?>(), focusedNodes)
    }

    @Test
    fun `GIVEN a screen reader is on WHEN the screen is restored right after a header that hides itself was expanded THEN no sub-item gets the focus`() {
        enableTouchExploration()
        composeTestRule.mainClock.autoAdvance = false
        val registry = mutableStateOf(SaveableStateRegistry(restoredValues = null, canBeSaved = { true }))
        val isShown = mutableStateOf(true)
        composeTestRule.setContent {
            if (isShown.value) {
                CompositionLocalProvider(LocalSaveableStateRegistry provides registry.value) {
                    Header(hideOnExpand = true)
                }
            }
        }
        composeTestRule.onNodeWithText(HEADER).performClick()
        composeTestRule.mainClock.advanceTimeByFrame()
        val focusedNodes = recordAccessibilityFocus()

        val saved = registry.value.performSave()
        isShown.value = false
        composeTestRule.mainClock.advanceTimeByFrame()
        registry.value = SaveableStateRegistry(restoredValues = saved, canBeSaved = { true })
        isShown.value = true
        composeTestRule.mainClock.advanceTimeBy(ANIMATION_TIME_MS)

        composeTestRule.onNodeWithText(FIRST).assertExists()
        assertEquals(emptyList<String?>(), focusedNodes)
    }

    @Test
    fun `GIVEN a screen reader is on and there are no sub-items WHEN a header that hides itself is expanded THEN it is hidden and nothing gets the focus`() {
        enableTouchExploration()
        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.setContent {
            view = LocalView.current
            AcornTheme {
                ExpandableHeaderItem(
                    title = MenuItemTitle(Text.String(HEADER)),
                    subMenuItems = emptyList(),
                    hideOnExpand = true,
                )
            }
        }
        val focusedNodes = recordAccessibilityFocus()

        composeTestRule.onNodeWithText(HEADER).performClick()
        composeTestRule.mainClock.advanceTimeByFrame()

        composeTestRule.onNodeWithText(HEADER).assertDoesNotExist()

        composeTestRule.mainClock.advanceTimeBy(ANIMATION_TIME_MS)

        assertEquals(emptyList<String?>(), focusedNodes)
    }

    private fun setHeader(hideOnExpand: Boolean, firstState: MenuItemState = MenuItemState.DEFAULT) {
        composeTestRule.setContent { Header(hideOnExpand, firstState) }
    }

    @Composable
    private fun Header(hideOnExpand: Boolean, firstState: MenuItemState = MenuItemState.DEFAULT) {
        view = LocalView.current
        AcornTheme {
            ExpandableHeaderItem(
                title = MenuItemTitle(Text.String(HEADER)),
                subMenuItems =
                    listOf(
                        StandardMenuItem(
                            title = MenuItemTitle(Text.String(FIRST)),
                            role = Role.Switch,
                            badge = MenuItemBadge(Text.String(FIRST_STATE)),
                            state = firstState,
                        ),
                        StandardMenuItem(title = MenuItemTitle(Text.String(SECOND))),
                    ),
                hideOnExpand = hideOnExpand,
            )
        }
    }

    // Compose only lets accessibility focus be placed when a touch exploration service, such as TalkBack, is on.
    private fun enableTouchExploration() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        shadowOf(context.getSystemService(AccessibilityManager::class.java)).apply {
            setEnabled(true)
            setTouchExplorationEnabled(true)
            setEnabledAccessibilityServiceList(listOf(AccessibilityServiceInfo()))
        }
    }

    private fun accessibilityFocusedState(): String? =
        view.accessibilityNodeProvider
            .findFocus(AccessibilityNodeInfo.FOCUS_ACCESSIBILITY)
            ?.stateDescription
            ?.toString()

    /**
     * Returns the state descriptions of the nodes that accessibility focus is moved to from now on, in order.
     *
     * Robolectric's window is never visible, so the window clears accessibility focus on its next layout. This records
     * which node each focus event puts it on, which is what TalkBack follows, instead of reading the focus back
     * afterwards. Node infos are not comparable in Robolectric, and the nodes around a sub-item share its bounds, so
     * only the sub-item's own node carries its state description.
     */
    private fun recordAccessibilityFocus(): List<String?> {
        val focusedNodes = mutableListOf<String?>()
        (view.parent as View).accessibilityDelegate =
            object : View.AccessibilityDelegate() {
                override fun onRequestSendAccessibilityEvent(
                    host: ViewGroup,
                    child: View,
                    event: AccessibilityEvent,
                ): Boolean {
                    if (event.eventType == AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED) {
                        focusedNodes += accessibilityFocusedState()
                    }
                    return super.onRequestSendAccessibilityEvent(host, child, event)
                }
            }
        return focusedNodes
    }

    private companion object {
        const val HEADER = "More"
        const val FIRST = "Translate page"
        const val FIRST_STATE = "Translate: on"
        const val SECOND = "Summarize page"
        const val ANIMATION_TIME_MS = 1000L
        const val FEW_FRAMES_MS = 100L
    }
}
