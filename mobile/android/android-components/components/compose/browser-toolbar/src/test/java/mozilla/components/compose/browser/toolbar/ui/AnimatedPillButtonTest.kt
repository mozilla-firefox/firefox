/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.ui

import android.graphics.drawable.ColorDrawable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.WindowInfo
import androidx.compose.ui.test.junit4.v2.createComposeRule
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarInteraction.BrowserToolbarEvent
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class AnimatedPillButtonTest {

    @get:Rule val composeTestRule = createComposeRule()

    private class FakeWindowInfo(focused: Boolean) : WindowInfo {
        override var isWindowFocused by mutableStateOf(focused)
    }

    private val finishedEvent = object : BrowserToolbarEvent {}
    private val dispatched = mutableListOf<BrowserToolbarEvent>()
    private val animationMillis = ANIMATION_DELAY_MILLIS + 2 * RESIZE_DURATION_MILLIS
    private val marginMillis = 100L

    private fun setPill(windowInfo: WindowInfo, animated: Boolean = true, isShown: () -> Boolean = { true }) {
        composeTestRule.mainClock.autoAdvance = false
        composeTestRule.setContent {
            CompositionLocalProvider(LocalWindowInfo provides windowInfo) {
                if (isShown()) {
                    AnimatedPillButton(
                        icon = ColorDrawable(),
                        text = "VPN On",
                        contentDescription = "VPN On",
                        animated = animated,
                        onClick = object : BrowserToolbarEvent {},
                        onInteraction = { dispatched.add(it) },
                        onAnimationFinished = finishedEvent,
                    )
                }
            }
        }
    }

    @Test
    fun `GIVEN the window has no focus WHEN focus is gained THEN the animation finishes once after the usual delay`() {
        val windowInfo = FakeWindowInfo(focused = false)
        setPill(windowInfo)

        composeTestRule.mainClock.advanceTimeBy(animationMillis + marginMillis)
        assertEquals(emptyList<BrowserToolbarEvent>(), dispatched)

        windowInfo.isWindowFocused = true
        Snapshot.sendApplyNotifications()
        composeTestRule.mainClock.advanceTimeBy(animationMillis + marginMillis)

        assertEquals(listOf(finishedEvent), dispatched)
    }

    @Test
    fun `GIVEN the window has focus WHEN the usual delay passes THEN the animation finishes once`() {
        setPill(FakeWindowInfo(focused = true))

        composeTestRule.mainClock.advanceTimeBy(animationMillis + marginMillis)

        assertEquals(listOf(finishedEvent), dispatched)
    }

    @Test
    fun `GIVEN the window has no focus AND the pill is not animated THEN the animation finishes at once`() {
        setPill(FakeWindowInfo(focused = false), animated = false)

        composeTestRule.mainClock.advanceTimeBy(marginMillis)

        assertEquals(listOf(finishedEvent), dispatched)
    }

    @Test
    fun `GIVEN the window never gains focus WHEN the focus timeout passes THEN the animation finishes once`() {
        setPill(FakeWindowInfo(focused = false))

        composeTestRule.mainClock.advanceTimeBy(WINDOW_FOCUS_TIMEOUT_MILLIS - marginMillis)
        assertEquals(emptyList<BrowserToolbarEvent>(), dispatched)

        composeTestRule.mainClock.advanceTimeBy(animationMillis + 2 * marginMillis)

        assertEquals(listOf(finishedEvent), dispatched)
    }

    @Test
    fun `GIVEN a pill was removed while the window had no focus WHEN a new pill is shown with focus THEN only the new pill finishes`() {
        val windowInfo = FakeWindowInfo(focused = false)
        var isShown by mutableStateOf(true)
        setPill(windowInfo, isShown = { isShown })
        composeTestRule.mainClock.advanceTimeBy(animationMillis + marginMillis)

        isShown = false
        Snapshot.sendApplyNotifications()
        composeTestRule.mainClock.advanceTimeBy(marginMillis)
        windowInfo.isWindowFocused = true
        Snapshot.sendApplyNotifications()
        composeTestRule.mainClock.advanceTimeBy(animationMillis + marginMillis)
        assertEquals(emptyList<BrowserToolbarEvent>(), dispatched)

        isShown = true
        Snapshot.sendApplyNotifications()
        composeTestRule.mainClock.advanceTimeBy(animationMillis + marginMillis)

        assertEquals(listOf(finishedEvent), dispatched)
    }
}
