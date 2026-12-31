/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.ui

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.WindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import mozilla.components.compose.browser.toolbar.ActionContainer
import mozilla.components.compose.browser.toolbar.BrowserDisplayToolbar
import mozilla.components.compose.browser.toolbar.R
import mozilla.components.compose.browser.toolbar.concept.Action
import mozilla.components.compose.browser.toolbar.concept.PageOrigin
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarInteraction.BrowserToolbarEvent
import mozilla.components.compose.browser.toolbar.store.ToolbarGravity.Top
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

private const val DELTA = 0.0001f
private const val CHECK = "CHECK"
private const val DESCRIPTION = "5 trackers blocked"

@RunWith(RobolectricTestRunner::class)
class ShieldCheckRevealTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val easing = CubicBezierEasing(0.2f, 0f, 0f, 1f)
    private val clicked = object : BrowserToolbarEvent {}
    private val animationShown = object : BrowserToolbarEvent {}
    private val animationFinished = object : BrowserToolbarEvent {}
    private val events = mutableListOf<BrowserToolbarEvent>()
    private var actions by mutableStateOf(emptyList<Action>())

    @Before
    fun setup() {
        composeTestRule.mainClock.autoAdvance = false
    }

    @Test
    fun `WHEN the animation ends THEN it is reported as finished only once`() {
        setContent(check())

        composeTestRule.mainClock.advanceTimeBy(2_000)
        assertEquals(0, finishedCount())

        composeTestRule.mainClock.advanceTimeBy(1_000)
        assertEquals(1, finishedCount())

        show(emptyList())
        assertEquals(1, finishedCount())
    }

    @Test
    fun `WHEN the check mark is fully drawn THEN the animation is reported as shown once, before it finishes`() {
        setContent(check())

        composeTestRule.mainClock.advanceTimeBy(800)
        assertEquals(0, shownCount())

        composeTestRule.mainClock.advanceTimeBy(400)
        assertEquals(1, shownCount())
        assertEquals(0, finishedCount())

        composeTestRule.mainClock.advanceTimeBy(2_000)
        assertEquals(1, shownCount())
        assertEquals(1, finishedCount())
    }

    @Test
    fun `GIVEN a running animation WHEN the shield becomes highlighted THEN the animation does not restart`() {
        setContent(check())
        composeTestRule.mainClock.advanceTimeBy(2_000)

        show(listOf(check(highlighted = true)))
        assertEquals(0, finishedCount())

        composeTestRule.mainClock.advanceTimeBy(1_000)

        assertEquals(1, finishedCount())
    }

    @Test
    fun `GIVEN the window has no focus WHEN focus is gained THEN the animation plays and finishes once`() {
        val windowInfo =
            object : WindowInfo {
                override var isWindowFocused by mutableStateOf(false)
            }
        composeTestRule.setContent {
            CompositionLocalProvider(LocalWindowInfo provides windowInfo) {
                ActionContainer(actions = listOf(check()), onInteraction = { events.add(it) })
            }
        }
        composeTestRule.mainClock.advanceTimeBy(3_000)
        assertEquals(0, shownCount())
        assertEquals(0, finishedCount())

        composeTestRule.runOnUiThread { windowInfo.isWindowFocused = true }
        composeTestRule.waitForIdle()
        composeTestRule.mainClock.advanceTimeBy(3_000)

        assertEquals(1, shownCount())
        assertEquals(1, finishedCount())
    }

    @Test
    fun `WHEN the animating shield is tapped THEN its click is reported`() {
        setContent(check())
        composeTestRule.mainClock.advanceTimeBy(1_000)

        composeTestRule.onNodeWithTag(CHECK).performClick()
        composeTestRule.mainClock.advanceTimeByFrame()

        assertEquals(1, events.count { it === clicked })
    }

    @Test
    fun `WHEN the animating shield is shown THEN an already present live region has its description`() {
        actions = listOf(staticShield())
        composeTestRule.setContent {
            BrowserDisplayToolbar(
                pageOrigin = PageOrigin(title = null, url = "https://www.mozilla.org", onClick = clicked),
                gravity = Top,
                progressBarConfig = null,
                pageActionsStart = actions,
                onInteraction = { events.add(it) },
            )
        }
        composeTestRule.mainClock.advanceTimeByFrame()
        val announcer = liveRegion().fetchSemanticsNode().id
        liveRegion().assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.ContentDescription))

        show(listOf(check()))
        liveRegion().assertContentDescriptionEquals(DESCRIPTION)
        assertEquals(announcer, liveRegion().fetchSemanticsNode().id)

        show(listOf(staticShield()))
        liveRegion().assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.ContentDescription))
        assertEquals(announcer, liveRegion().fetchSemanticsNode().id)
    }

    @Test
    fun `WHEN the check timeline advances THEN the shield and the check mark follow the designed values`() {
        listOf(
                CheckFrame(t = 0f, tint = 0f, scale = 1f, fade = 0f, trim = 0f),
                CheckFrame(t = 225f, tint = eased(225f / 400), scale = 1f + 0.35f * eased(0.5f), fade = 0f, trim = 0f),
                CheckFrame(t = 450f, tint = 1f, scale = 1.35f, fade = 0f, trim = 0f),
                CheckFrame(t = 500f, tint = 1f, scale = 1.35f, fade = 0f, trim = 0f),
                CheckFrame(t = 600f, tint = 1f, scale = 1.35f, fade = 1f, trim = eased(50f / 400)),
                CheckFrame(t = 950f, tint = 1f, scale = 1.35f, fade = 1f, trim = 1f),
                CheckFrame(t = 1899f, tint = 1f, scale = 1.35f, fade = 1f, trim = 1f),
                CheckFrame(t = 1900f, tint = 1f, scale = 1.35f, fade = 1f, trim = 1f),
                CheckFrame(t = 2300f, tint = 0f, scale = 1.35f - 0.35f * eased(400f / 450), fade = 1f, trim = 1f),
                CheckFrame(t = 2350f, tint = 0f, scale = 1f, fade = 1f, trim = 1f),
                CheckFrame(t = 2600f, tint = 0f, scale = 1f, fade = 1f, trim = 1f),
            )
            .forEach { (t, tint, scale, fade, trim) ->
                assertEquals("checkTint at $t", tint, checkTint(t), DELTA)
                assertEquals("checkScale at $t", scale, checkScale(t), DELTA)
                assertEquals("checkFade at $t", fade, checkFade(t), DELTA)
                assertEquals("checkTrim at $t", trim, checkTrim(t), DELTA)
            }
    }

    private fun check(highlighted: Boolean = false) =
        Action.ShieldCheckRevealAction(
            contentDescription = DESCRIPTION,
            highlighted = highlighted,
            onClick = clicked,
            testTag = CHECK,
            onAnimationShown = animationShown,
            onAnimationFinished = animationFinished,
        )

    private fun staticShield() =
        Action.ActionButtonRes(
            drawableResId = iconsR.drawable.mozac_ic_shield_checkmark_24,
            contentDescription = R.string.mozac_clear_button_description,
            onClick = clicked,
        )

    private fun liveRegion() =
        composeTestRule.onNode(SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite))

    private fun setContent(action: Action) {
        actions = listOf(action)
        composeTestRule.setContent { ActionContainer(actions = actions, onInteraction = { events.add(it) }) }
    }

    private fun show(newActions: List<Action>) {
        composeTestRule.runOnUiThread { actions = newActions }
        composeTestRule.waitForIdle()
        composeTestRule.mainClock.advanceTimeBy(100)
    }

    private fun shownCount() = events.count { it === animationShown }

    private fun finishedCount() = events.count { it === animationFinished }

    private fun eased(fraction: Float) = easing.transform(fraction)

    private data class CheckFrame(
        val t: Float,
        val tint: Float,
        val scale: Float,
        val fade: Float,
        val trim: Float,
    )
}
