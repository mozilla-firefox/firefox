/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.ui

import android.view.KeyEvent
import android.view.inputmethod.InputConnection
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.ui.text.TextRange
import mozilla.components.concept.toolbar.AutocompleteResult
import mozilla.components.support.test.any
import mozilla.components.support.test.mock
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.never
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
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
}
