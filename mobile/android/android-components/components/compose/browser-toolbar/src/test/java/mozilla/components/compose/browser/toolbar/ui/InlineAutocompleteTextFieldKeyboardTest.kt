/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.ui

import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.pressKey
import mozilla.components.compose.browser.toolbar.concept.BrowserToolbarTestTags.ADDRESSBAR_SEARCH_BOX
import mozilla.components.concept.toolbar.AutocompleteResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class InlineAutocompleteTextFieldKeyboardTest {

    @get:Rule val composeTestRule = createComposeRule()

    private lateinit var hostView: View
    private var query by mutableStateOf("")
    private var suggestion by mutableStateOf<AutocompleteResult?>(null)
    private val reportedQueries = mutableListOf<String>()
    private var afterComposition: (() -> Unit)? = null

    /** Shows the text field with a host that, like the toolbar store, stores a reported query at once. */
    private fun setContentStoringQueries() {
        composeTestRule.setContent {
            hostView = LocalView.current
            InlineAutocompleteTextField(
                query = query,
                hint = "",
                suggestion = suggestion,
                showQueryAsPreselected = false,
                usePrivateModeQueries = false,
                onUrlEdit = {
                    reportedQueries += it.current
                    query = it.current
                },
            )
            SideEffect { afterComposition?.invoke() }
        }
        composeTestRule.waitForIdle()
    }

    /** Shows the text field with a host that only records reported queries; the test applies them. */
    private fun setContentRecordingQueries(setContent: (@Composable () -> Unit) -> Unit = composeTestRule::setContent) {
        setContent {
            hostView = LocalView.current
            InlineAutocompleteTextField(
                query = query,
                hint = "",
                suggestion = null,
                showQueryAsPreselected = false,
                usePrivateModeQueries = false,
                onUrlEdit = { reportedQueries += it.current },
            )
        }
        composeTestRule.waitForIdle()
    }

    private fun inputConnection(): InputConnection = composeTestRule.runOnUiThread {
        checkNotNull(hostView.onCreateInputConnection(EditorInfo())) { "No active input session" }
    }

    private fun keyboard(block: () -> Unit) = composeTestRule.runOnUiThread(block)

    private fun shownText(): String =
        composeTestRule
            .onNodeWithTag(ADDRESSBAR_SEARCH_BOX)
            .fetchSemanticsNode()
            .config[SemanticsProperties.EditableText]
            .text

    @Test
    fun `WHEN a letter is typed right after every composition THEN no typed letter is lost`() {
        setContentStoringQueries()
        val ic = inputConnection()
        val typed = "thequickbrownfoxjumpsoverthelazydog"
        val remaining = ArrayDeque(typed.drop(1).toList())
        afterComposition = {
            remaining.removeFirstOrNull()?.let { ic.commitText(it.toString(), 1) }
        }

        keyboard { ic.commitText(typed.first().toString(), 1) }
        composeTestRule.waitForIdle()

        assertEquals(typed, shownText())
        assertEquals(typed, query)
    }

    @Test
    fun `WHEN backspace and then a letter are typed right after compositions THEN the deletion is kept`() {
        setContentStoringQueries()
        val ic = inputConnection()
        var step = 0

        keyboard { ic.commitText("a", 1) }
        composeTestRule.waitForIdle()
        afterComposition = {
            if (step == 0 && query == "ab") {
                step = 1
                ic.deleteSurroundingText(1, 0)
            } else if (step == 1 && query == "a") {
                step = 2
                ic.commitText("c", 1)
            }
        }
        keyboard { ic.commitText("b", 1) }
        composeTestRule.waitForIdle()

        assertEquals(2, step)
        assertEquals("ac", shownText())
        assertEquals("ac", query)
    }

    @Test
    fun `GIVEN the host applies an older query WHEN more text was typed meanwhile THEN the newer text is kept`() {
        setContentRecordingQueries()
        val ic = inputConnection()

        keyboard { ic.commitText("a", 1) }
        keyboard { ic.commitText("b", 1) }
        query = reportedQueries.first()
        composeTestRule.waitForIdle()

        assertEquals("ab", shownText())
    }

    @Test
    fun `GIVEN the host applies queries one step late WHEN letters are typed and deleted THEN the text is what was typed`() {
        setContentRecordingQueries()
        val ic = inputConnection()
        val backspace: Char? = null
        val operations: List<Char?> = "mozx".toList() + backspace + "illa.org".toList()

        operations.forEachIndexed { index, letter ->
            keyboard {
                when (letter) {
                    backspace -> ic.deleteSurroundingText(1, 0)
                    else -> ic.commitText(letter.toString(), 1)
                }
            }
            if (index > 0) {
                query = reportedQueries[index - 1]
                composeTestRule.waitForIdle()
            }
        }
        query = reportedQueries.last()
        composeTestRule.waitForIdle()

        assertEquals("mozilla.org", shownText())
    }

    @Test
    fun `GIVEN text was typed WHEN the query is changed from outside THEN it replaces the text`() {
        setContentStoringQueries()
        val ic = inputConnection()

        keyboard { ic.commitText("a", 1) }
        keyboard { ic.commitText("b", 1) }
        keyboard { ic.commitText("c", 1) }
        composeTestRule.waitForIdle()
        query = "xyz"
        composeTestRule.waitForIdle()

        assertEquals("xyz", shownText())
    }

    @Test
    fun `GIVEN text was typed WHEN the query is changed from outside to an earlier typed text THEN it replaces the text`() {
        setContentStoringQueries()
        val ic = inputConnection()

        keyboard { ic.commitText("a", 1) }
        keyboard { ic.commitText("b", 1) }
        keyboard { ic.commitText("c", 1) }
        composeTestRule.waitForIdle()
        query = "a"
        composeTestRule.waitForIdle()

        assertEquals("a", shownText())
    }

    @Test
    fun `GIVEN text was typed WHEN the text field is restored with a host that kept another query THEN the query of the host is shown`() {
        val restorationTester = StateRestorationTester(composeTestRule)
        setContentRecordingQueries(restorationTester::setContent)
        val ic = inputConnection()

        keyboard { ic.commitText("a", 1) }
        keyboard { ic.commitText("b", 1) }
        keyboard { ic.commitText("c", 1) }
        composeTestRule.waitForIdle()
        assertEquals("abc", shownText())
        restorationTester.emulateSavedInstanceStateRestore()
        composeTestRule.waitForIdle()

        assertEquals("", shownText())
    }

    @Test
    fun `WHEN the keyboard commits letters in bursts between frames THEN all letters are kept in order`() {
        setContentStoringQueries()
        val ic = inputConnection()
        val random = java.util.Random(SEED)
        val typed = (1..LETTER_COUNT).map { 'a' + random.nextInt(ALPHABET_SIZE) }.joinToString("")

        composeTestRule.mainClock.autoAdvance = false
        typed.forEach { letter ->
            keyboard { ic.commitText(letter.toString(), 1) }
            if (random.nextInt(BURST_ODDS) == 0) {
                composeTestRule.mainClock.advanceTimeByFrame()
            }
        }
        composeTestRule.mainClock.autoAdvance = true
        composeTestRule.waitForIdle()

        assertEquals(typed, shownText())
        assertEquals(typed, reportedQueries.last())
    }

    @Test
    fun `WHEN hardware keys are pressed in bursts between frames THEN all letters are kept in order`() {
        setContentStoringQueries()
        val random = java.util.Random(SEED)
        val keys = listOf(Key.A, Key.B, Key.C, Key.D, Key.E)
        val pressed = (1..LETTER_COUNT).map { random.nextInt(keys.size) }
        val typed = pressed.map { 'a' + it }.joinToString("")

        composeTestRule.mainClock.autoAdvance = false
        pressed.forEach { index ->
            composeTestRule.onNodeWithTag(ADDRESSBAR_SEARCH_BOX).performKeyInput { pressKey(keys[index]) }
            if (random.nextInt(BURST_ODDS) == 0) {
                composeTestRule.mainClock.advanceTimeByFrame()
            }
        }
        composeTestRule.mainClock.autoAdvance = true
        composeTestRule.waitForIdle()

        assertEquals(typed, shownText())
        assertEquals(typed, reportedQueries.last())
    }

    @Test
    fun `GIVEN a suggestion is shown WHEN backspace is pressed twice before the next frame THEN the first hides the suggestion and the second deletes a letter`() {
        query = "wiki"
        suggestion =
            AutocompleteResult(
                input = "wiki",
                text = "wikipedia.org",
                url = "https://wikipedia.org",
                source = "test",
                totalItems = 1,
            )
        setContentStoringQueries()
        val ic = inputConnection()
        assertEquals("wikipedia.org", shownText())
        composeTestRule.mainClock.autoAdvance = false

        keyboard { ic.deleteSurroundingText(1, 0) }
        keyboard { ic.deleteSurroundingText(1, 0) }
        composeTestRule.mainClock.autoAdvance = true
        composeTestRule.waitForIdle()

        assertEquals("wik", shownText())
        assertEquals(listOf("wik"), reportedQueries)
    }

    @Test
    fun `GIVEN a suggestion is shown WHEN backspace and then the right arrow key are sent before the next frame THEN the hidden suggestion is not accepted`() {
        query = "wiki"
        suggestion =
            AutocompleteResult(
                input = "wiki",
                text = "wikipedia.org",
                url = "https://wikipedia.org",
                source = "test",
                totalItems = 1,
            )
        setContentStoringQueries()
        val ic = inputConnection()
        assertEquals("wikipedia.org", shownText())
        composeTestRule.mainClock.autoAdvance = false

        keyboard { ic.deleteSurroundingText(1, 0) }
        keyboard { ic.sendKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DPAD_RIGHT)) }
        composeTestRule.mainClock.autoAdvance = true
        composeTestRule.waitForIdle()

        assertEquals("wiki", shownText())
        assertTrue(reportedQueries.isEmpty())
    }

    @Test
    fun `GIVEN a suggestion is shown WHEN backspace and then the right arrow key of a hardware keyboard are pressed before the next frame THEN the hidden suggestion is not accepted`() {
        query = "wiki"
        suggestion =
            AutocompleteResult(
                input = "wiki",
                text = "wikipedia.org",
                url = "https://wikipedia.org",
                source = "test",
                totalItems = 1,
            )
        setContentStoringQueries()
        val ic = inputConnection()
        assertEquals("wikipedia.org", shownText())
        composeTestRule.mainClock.autoAdvance = false

        keyboard { ic.deleteSurroundingText(1, 0) }
        composeTestRule.onNodeWithTag(ADDRESSBAR_SEARCH_BOX).performKeyInput { pressKey(Key.DirectionRight) }
        composeTestRule.mainClock.autoAdvance = true
        composeTestRule.waitForIdle()

        assertEquals("wiki", shownText())
        assertTrue(reportedQueries.isEmpty())
    }

    @Test
    fun `WHEN the initial query is received THEN it is not a change from outside`() {
        val queries = PendingQueries("")
        queries.add("t")

        assertFalse(queries.isOutsideChange("", "t"))
    }

    @Test
    fun `WHEN a reported query is received back THEN it is not a change from outside`() {
        val queries = PendingQueries("")
        queries.add("a")

        assertFalse(queries.isOutsideChange("a", "a"))
    }

    @Test
    fun `WHEN an older reported query is received after newer ones were reported THEN neither it nor the newer ones are changes from outside`() {
        val queries = PendingQueries("")
        queries.add("a")
        queries.add("ab")
        queries.add("abc")

        assertFalse(queries.isOutsideChange("a", "abc"))
        assertFalse(queries.isOutsideChange("ab", "abc"))
        assertFalse(queries.isOutsideChange("abc", "abc"))
    }

    @Test
    fun `WHEN a query which was not reported is received THEN it is a change from outside`() {
        val queries = PendingQueries("")
        queries.add("a")

        assertTrue(queries.isOutsideChange("x", "a"))
    }

    @Test
    fun `GIVEN a change from outside was received WHEN an earlier reported query is received THEN it is a change from outside too`() {
        val queries = PendingQueries("")
        queries.add("a")
        queries.add("ab")

        assertTrue(queries.isOutsideChange("x", "ab"))
        assertTrue(queries.isOutsideChange("a", "x"))
    }

    @Test
    fun `WHEN a query was reported, undone and the first report is received THEN the later reports are still known`() {
        val queries = PendingQueries("a")
        queries.add("ab")
        queries.add("a")

        assertFalse(queries.isOutsideChange("ab", "a"))
        assertFalse(queries.isOutsideChange("a", "a"))
    }

    @Test
    fun `GIVEN text was typed and undone WHEN the query equal to the text is received THEN the undone text is a change from outside`() {
        val queries = PendingQueries("")
        queries.add("a")
        queries.add("ab")
        queries.add("a")

        assertFalse(queries.isOutsideChange("a", "a"))
        assertTrue(queries.isOutsideChange("ab", "a"))
    }

    private companion object {
        const val SEED = 2091812L
        const val LETTER_COUNT = 200
        const val ALPHABET_SIZE = 26
        const val BURST_ODDS = 4
    }
}
