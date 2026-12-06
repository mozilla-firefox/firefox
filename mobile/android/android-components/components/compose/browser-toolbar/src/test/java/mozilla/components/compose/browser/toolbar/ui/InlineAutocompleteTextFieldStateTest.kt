/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.ui

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.ui.text.TextRange
import mozilla.components.concept.toolbar.AutocompleteResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class InlineAutocompleteTextFieldStateTest {
    private val reportedEdits = mutableListOf<BrowserToolbarQuery>()
    private val textWhenReported = mutableListOf<String>()

    private fun stateOf(text: String, suggestionText: String? = null): InlineAutocompleteTextFieldState {
        val state = InlineAutocompleteTextFieldState(TextFieldState(text, TextRange(text.length)))
        state.suggestion = suggestionText?.let { suggestionOf(it) }
        state.onUrlEdit = {
            reportedEdits += it
            textWhenReported += state.text
        }
        return state
    }

    private fun suggestionOf(text: String) =
        AutocompleteResult(
            input = "wiki",
            text = text,
            url = "https://$text",
            source = "test",
            totalItems = 1,
        )

    @Test
    fun `GIVEN no suggestion THEN there is nothing to accept`() {
        val state = stateOf("wiki")

        assertNull(state.acceptableSuggestion)
        assertFalse(state.acceptSuggestion())
        assertTrue(reportedEdits.isEmpty())
        assertEquals("wiki", state.text)
    }

    @Test
    fun `GIVEN a suggestion which continues the typed text THEN it can be accepted`() {
        val state = stateOf("wiki", "wikipedia.org")

        assertEquals("wikipedia.org", state.acceptableSuggestion)
    }

    @Test
    fun `GIVEN the suggestion is not in use THEN there is nothing to accept`() {
        val state = stateOf("wiki", "wikipedia.org")
        state.useSuggestion = false

        assertNull(state.acceptableSuggestion)
        assertFalse(state.acceptSuggestion())
        assertTrue(reportedEdits.isEmpty())
        assertEquals("wiki", state.text)
    }

    @Test
    fun `GIVEN a suggestion which does not continue the typed text THEN there is nothing to accept`() {
        val state = stateOf("wikx", "wikipedia.org")

        assertNull(state.acceptableSuggestion)
        assertFalse(state.acceptSuggestion())
        assertTrue(reportedEdits.isEmpty())
        assertEquals("wikx", state.text)
    }

    @Test
    fun `GIVEN the typed text is the whole suggestion THEN there is nothing to accept`() {
        val state = stateOf("wikipedia.org", "wikipedia.org")

        assertNull(state.acceptableSuggestion)
        assertFalse(state.acceptSuggestion())
        assertTrue(reportedEdits.isEmpty())
    }

    @Test
    fun `WHEN the suggestion is accepted THEN it is reported before it becomes the typed text`() {
        val state = stateOf("wiki", "wikipedia.org")

        assertTrue(state.acceptSuggestion())

        assertEquals(listOf(BrowserToolbarQuery(previous = "wiki", current = "wikipedia.org")), reportedEdits)
        assertEquals(listOf("wiki"), textWhenReported)
        assertEquals("wikipedia.org", state.text)
        assertEquals(TextRange(13), state.textFieldState.selection)
    }

    @Test
    fun `WHEN the suggestion is accepted selecting all THEN it is reported and the whole text is selected`() {
        val state = stateOf("wiki", "wikipedia.org")

        assertTrue(state.acceptSuggestion(selectAll = true))

        assertEquals(listOf(BrowserToolbarQuery(previous = "wiki", current = "wikipedia.org")), reportedEdits)
        assertEquals("wikipedia.org", state.text)
        assertEquals(TextRange(0, 13), state.textFieldState.selection)
    }

    @Test
    fun `GIVEN an edit was reported WHEN an older one is received back THEN the typed text is kept`() {
        val state = stateOf("wi")
        state.textFieldState.edit { replace(0, length, "wik") }
        state.reportEdit(BrowserToolbarQuery(previous = "wi", current = "wik"))
        state.textFieldState.edit { replace(0, length, "wiki") }
        state.reportEdit(BrowserToolbarQuery(previous = "wik", current = "wiki"))

        state.applyQuery("wik")

        assertEquals("wiki", state.text)
    }

    @Test
    fun `WHEN a query which was not reported is received THEN it replaces the typed text with the cursor at its end`() {
        val state = stateOf("wiki")

        state.applyQuery("mozilla")

        assertEquals("mozilla", state.text)
        assertEquals(TextRange(7), state.textFieldState.selection)
    }

    @Test
    fun `WHEN text is pasted THEN the edit is reported`() {
        val state = InlineAutocompleteTextFieldState(TextFieldState("mozilla", TextRange(3)))
        state.onUrlEdit = { reportedEdits += it }

        state.paste("X")

        assertEquals(listOf(BrowserToolbarQuery(previous = "mozilla", current = "mozXilla")), reportedEdits)
    }

    @Test
    fun `WHEN a keyboard call runs THEN the suggestion is hidden during it and shown again after`() {
        val state = stateOf("wiki", "wikipedia.org")
        var hiddenInside: Boolean? = null

        val result = state.withSuggestionHiddenFromKeyboard {
            hiddenInside = state.isSuggestionHiddenFromKeyboard
            "result"
        }

        assertEquals(true, hiddenInside)
        assertFalse(state.isSuggestionHiddenFromKeyboard)
        assertEquals("result", result)
    }

    @Test
    fun `WHEN a keyboard call inside another one ends THEN the suggestion stays hidden until the outer one ends`() {
        val state = stateOf("wiki", "wikipedia.org")
        var hiddenAfterInner: Boolean? = null

        state.withSuggestionHiddenFromKeyboard {
            state.withSuggestionHiddenFromKeyboard {}
            hiddenAfterInner = state.isSuggestionHiddenFromKeyboard
        }

        assertEquals(true, hiddenAfterInner)
        assertFalse(state.isSuggestionHiddenFromKeyboard)
    }

    @Test
    fun `WHEN a keyboard call fails THEN the suggestion is shown again`() {
        val state = stateOf("wiki", "wikipedia.org")

        try {
            state.withSuggestionHiddenFromKeyboard { throw IllegalStateException() }
        } catch (_: IllegalStateException) {}

        assertFalse(state.isSuggestionHiddenFromKeyboard)
    }

    @Test
    fun `GIVEN no suggestion WHEN a keyboard call runs THEN nothing is hidden`() {
        val state = stateOf("wiki")
        var hiddenInside: Boolean? = null

        state.withSuggestionHiddenFromKeyboard { hiddenInside = state.isSuggestionHiddenFromKeyboard }

        assertEquals(false, hiddenInside)
    }
}
