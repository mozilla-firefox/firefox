/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.click
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import mozilla.components.compose.browser.toolbar.BrowserDisplayToolbar
import mozilla.components.compose.browser.toolbar.R
import mozilla.components.compose.browser.toolbar.concept.Action
import mozilla.components.compose.browser.toolbar.concept.BrowserToolbarTestTags.ADDRESSBAR_URL_BOX
import mozilla.components.compose.browser.toolbar.concept.PageOrigin
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarInteraction.BrowserToolbarEvent
import mozilla.components.compose.browser.toolbar.store.ToolbarGravity.Top
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

private const val PILL = "PILL"
private const val LABEL = "5 trackers blocked"

@RunWith(RobolectricTestRunner::class)
class AnimatedPillActionTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val clicked = object : BrowserToolbarEvent {}
    private val originClicked = object : BrowserToolbarEvent {}
    private val shown = object : BrowserToolbarEvent {}
    private val finished = object : BrowserToolbarEvent {}
    private val events = mutableListOf<BrowserToolbarEvent>()
    private val shield =
        Action.ActionButtonRes(
            drawableResId = iconsR.drawable.mozac_ic_shield_checkmark_24,
            contentDescription = R.string.mozac_clear_button_description,
            onClick = clicked,
        )
    private val pill =
        Action.AnimatedPillAction(
            iconResId = iconsR.drawable.mozac_ic_shield_checkmark_24,
            text = LABEL,
            delayMillis = 2_000L,
            onClick = clicked,
            testTag = PILL,
            onAnimationShown = shown,
            onAnimationFinished = finished,
        )
    private var action by mutableStateOf<Action>(shield)

    @Before
    fun setup() {
        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.setContent {
            BrowserDisplayToolbar(
                pageOrigin = PageOrigin(title = null, url = "https://www.mozilla.org", onClick = originClicked),
                gravity = Top,
                progressBarConfig = null,
                pageActionsStart = listOf(action),
                onInteraction = { events.add(it) },
            )
        }
        composeTestRule.mainClock.advanceTimeByFrame()
    }

    @Test
    fun `WHEN the pill collapses after its delay THEN the URL returns and completion is reported once`() {
        val originalLeft = bounds(ADDRESSBAR_URL_BOX).left
        show(pill)
        val growing = bounds(PILL)
        assertTrue(events.isEmpty())
        composeTestRule.mainClock.advanceTimeBy(RESIZE_DURATION_MILLIS.toLong())
        val expanded = bounds(PILL)
        assertTrue(growing.right < expanded.right)
        assertEquals(listOf(shown), events)

        composeTestRule.mainClock.advanceTimeBy(pill.delayMillis - 400)
        composeTestRule.onNodeWithText(LABEL).assertIsDisplayed()
        assertEquals(expanded, bounds(PILL))
        assertTrue(bounds(ADDRESSBAR_URL_BOX).left > originalLeft)

        composeTestRule.mainClock.advanceTimeBy(RESIZE_DURATION_MILLIS + 500L)
        val collapsed = bounds(PILL)
        assertEquals(40f, (collapsed.right - collapsed.left).value, 0.5f)
        assertEquals(originalLeft, bounds(ADDRESSBAR_URL_BOX).left)
        assertEquals(listOf(shown, finished), events)
    }

    @Test
    fun `WHEN the pill is tapped THEN its click is reported`() {
        show(pill)
        composeTestRule.onNodeWithTag(PILL).performTouchInput { click(center) }
        composeTestRule.mainClock.advanceTimeByFrame()

        assertEquals(listOf(clicked), events)
    }

    @Test
    fun `WHEN the pill becomes highlighted THEN the animation does not restart`() {
        show(pill)
        composeTestRule.mainClock.advanceTimeBy(1_000)
        show(pill.copy(highlighted = true))
        composeTestRule.mainClock.advanceTimeBy(1_700)

        assertEquals(listOf(shown, finished), events)
    }

    @Test
    fun `WHEN the pill is shown THEN the existing live region announces its label`() {
        val announcer = liveRegion().fetchSemanticsNode().id
        liveRegion().assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.ContentDescription))

        show(pill)
        liveRegion().assertContentDescriptionEquals(LABEL)
        assertEquals(announcer, liveRegion().fetchSemanticsNode().id)

        show(shield)
        liveRegion().assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.ContentDescription))
        assertEquals(announcer, liveRegion().fetchSemanticsNode().id)
    }

    private fun liveRegion() =
        composeTestRule.onNode(SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite))

    private fun show(next: Action) {
        composeTestRule.runOnUiThread { action = next }
        composeTestRule.waitForIdle()
        composeTestRule.mainClock.advanceTimeBy(100)
    }

    private fun bounds(tag: String) = composeTestRule.onNodeWithTag(tag).getUnclippedBoundsInRoot()
}
