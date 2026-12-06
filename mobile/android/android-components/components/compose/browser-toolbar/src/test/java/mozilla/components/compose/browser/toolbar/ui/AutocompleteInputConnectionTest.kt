/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.ui

import android.view.KeyEvent
import android.view.inputmethod.CompletionInfo
import android.view.inputmethod.CorrectionInfo
import android.view.inputmethod.ExtractedText
import android.view.inputmethod.ExtractedTextRequest
import android.view.inputmethod.InputConnection
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.ui.text.TextRange
import mozilla.components.concept.toolbar.AutocompleteResult
import mozilla.components.support.test.any
import mozilla.components.support.test.mock
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.never
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.stubbing.Answer
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class AutocompleteInputConnectionTest {
    private val delegate: InputConnection = mock()
    private val state = InlineAutocompleteTextFieldState(TextFieldState("wiki", TextRange(4)))
    private val connection = AutocompleteInputConnection(delegate, state)

    private fun suggest() {
        state.suggestion =
            AutocompleteResult(
                input = "wiki",
                text = "wikipedia.org",
                url = "https://wikipedia.org",
                source = "test",
                totalItems = 1,
            )
    }

    @Test
    fun `GIVEN nothing to accept WHEN the keyboard sends the right arrow key THEN the key is passed on`() {
        val event = KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DPAD_RIGHT)

        connection.sendKeyEvent(event)

        verify(delegate).sendKeyEvent(event)
        assertEquals("wiki", state.text)
    }

    @Test
    fun `GIVEN a suggestion to accept WHEN the keyboard sends the right arrow key THEN the key down and the key up are not passed on`() {
        suggest()

        assertTrue(connection.sendKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DPAD_RIGHT)))
        assertEquals("wikipedia.org", state.text)
        assertTrue(connection.sendKeyEvent(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_DPAD_RIGHT)))

        verify(delegate, never()).sendKeyEvent(any())
    }

    @Test
    fun `GIVEN a suggestion to accept WHEN the keyboard sends another key THEN the key is passed on`() {
        suggest()
        val event = KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DPAD_LEFT)

        connection.sendKeyEvent(event)

        verify(delegate).sendKeyEvent(event)
        assertEquals("wiki", state.text)
    }

    @Test
    fun `GIVEN a suggestion to accept WHEN the keyboard asks for the cursor at the end of the typed text for the first time THEN the request is passed on`() {
        suggest()

        connection.setSelection(4, 4)

        verify(delegate).setSelection(4, 4)
        assertEquals("wiki", state.text)
    }

    @Test
    fun `GIVEN a suggestion to accept WHEN the keyboard asks again for the cursor at the end of the typed text THEN the suggestion is accepted and the request is not passed on`() {
        suggest()

        connection.setSelection(4, 4)
        connection.setSelection(4, 4)

        assertEquals("wikipedia.org", state.text)
        verify(delegate, times(1)).setSelection(4, 4)
    }

    @Test
    fun `GIVEN a batch inside another one WHEN the inner one ends THEN the suggestion is not accepted until the outer one ends`() {
        suggest()
        connection.setSelection(4, 4)

        connection.beginBatchEdit()
        connection.beginBatchEdit()
        connection.setSelection(4, 4)
        connection.endBatchEdit()

        assertEquals("wiki", state.text)

        connection.endBatchEdit()

        assertEquals("wikipedia.org", state.text)
        verify(delegate, times(2)).setSelection(4, 4)
    }

    @Test
    fun `GIVEN a batch which changed the text WHEN it ends THEN a cursor request made in it does not accept the suggestion`() {
        suggest()
        connection.setSelection(4, 4)

        connection.beginBatchEdit()
        connection.setSelection(4, 4)
        state.textFieldState.edit { append("p") }
        connection.endBatchEdit()

        assertEquals("wikip", state.text)
    }

    @Test
    fun `GIVEN a batch which asked to accept and changed the text WHEN a later batch has no cursor request THEN the suggestion is not accepted`() {
        suggest()
        connection.setSelection(4, 4)

        connection.beginBatchEdit()
        connection.setSelection(4, 4)
        state.textFieldState.edit { append("p") }
        connection.endBatchEdit()
        connection.beginBatchEdit()
        connection.finishComposingText()
        connection.endBatchEdit()

        assertEquals("wikip", state.text)
    }

    @Test
    fun `GIVEN no suggestion WHEN one arrives after the cursor request of a batch THEN it is not accepted`() {
        connection.setSelection(4, 4)

        connection.beginBatchEdit()
        connection.setSelection(4, 4)
        suggest()
        connection.endBatchEdit()

        assertEquals("wiki", state.text)
    }

    @Test
    fun `GIVEN the end of a batch which was never started WHEN a batch only asks for the cursor at the end THEN the suggestion is accepted`() {
        suggest()
        connection.setSelection(4, 4)

        connection.endBatchEdit()
        connection.beginBatchEdit()
        connection.setSelection(4, 4)
        assertEquals("wiki", state.text)
        connection.endBatchEdit()

        assertEquals("wikipedia.org", state.text)
        verify(delegate, times(2)).setSelection(4, 4)
    }

    @Test
    fun `GIVEN a suggestion WHEN the keyboard reads or changes the text THEN the call is passed on with the suggestion hidden`() {
        suggest()
        val hiddenDuringCalls = mutableListOf<Boolean>()

        fun <T> answering(result: T): Answer<T> = Answer {
            hiddenDuringCalls += state.isSuggestionHiddenFromKeyboard
            result
        }

        val extractedTextRequest = ExtractedTextRequest()
        val extractedText = ExtractedText()
        val completionInfo = CompletionInfo(0, 0, "a")
        val correctionInfo = CorrectionInfo(0, "a", "b")

        doAnswer(answering<CharSequence?>("marker")).`when`(delegate).getTextBeforeCursor(3, 1)
        doAnswer(answering<CharSequence?>("marker")).`when`(delegate).getTextAfterCursor(4, 1)
        doAnswer(answering<CharSequence?>("marker")).`when`(delegate).getSelectedText(1)
        doAnswer(answering(7)).`when`(delegate).getCursorCapsMode(2)
        doAnswer(answering<ExtractedText?>(extractedText)).`when`(delegate).getExtractedText(extractedTextRequest, 1)
        doAnswer(answering(true)).`when`(delegate).deleteSurroundingText(2, 1)
        doAnswer(answering(true)).`when`(delegate).deleteSurroundingTextInCodePoints(2, 1)
        doAnswer(answering(true)).`when`(delegate).setComposingText("a", 2)
        doAnswer(answering(true)).`when`(delegate).setComposingRegion(1, 3)
        doAnswer(answering(true)).`when`(delegate).finishComposingText()
        doAnswer(answering(true)).`when`(delegate).commitText("a", 2)
        doAnswer(answering(true)).`when`(delegate).commitCompletion(completionInfo)
        doAnswer(answering(true)).`when`(delegate).commitCorrection(correctionInfo)
        doAnswer(answering(true)).`when`(delegate).performContextMenuAction(5)
        doAnswer(answering(true)).`when`(delegate).beginBatchEdit()
        doAnswer(answering(true)).`when`(delegate).endBatchEdit()
        doAnswer(answering(true)).`when`(delegate).setSelection(1, 3)

        assertEquals("marker", connection.getTextBeforeCursor(3, 1))
        assertEquals("marker", connection.getTextAfterCursor(4, 1))
        assertEquals("marker", connection.getSelectedText(1))
        assertEquals(7, connection.getCursorCapsMode(2))
        assertSame(extractedText, connection.getExtractedText(extractedTextRequest, 1))
        assertTrue(connection.deleteSurroundingText(2, 1))
        assertTrue(connection.deleteSurroundingTextInCodePoints(2, 1))
        assertTrue(connection.setComposingText("a", 2))
        assertTrue(connection.setComposingRegion(1, 3))
        assertTrue(connection.finishComposingText())
        assertTrue(connection.commitText("a", 2))
        assertTrue(connection.commitCompletion(completionInfo))
        assertTrue(connection.commitCorrection(correctionInfo))
        assertTrue(connection.performContextMenuAction(5))
        assertTrue(connection.beginBatchEdit())
        assertTrue(connection.endBatchEdit())
        assertTrue(connection.setSelection(1, 3))

        assertEquals(List(17) { true }, hiddenDuringCalls)
        assertFalse(state.isSuggestionHiddenFromKeyboard)
    }
}
