/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.ui

import androidx.annotation.VisibleForTesting
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.TextRange
import mozilla.components.concept.toolbar.AutocompleteResult

private const val MAX_PENDING_QUERIES = 100

/**
 * What an [InlineAutocompleteTextField] knows about its text: the typed text, the suggestion that can complete it and
 * whether that suggestion is in use.
 *
 * @property textFieldState The state of the typed text.
 */
@Stable
internal class InlineAutocompleteTextFieldState(val textFieldState: TextFieldState) {
    /** The latest autocomplete suggestion for the typed text, if any. */
    var suggestion: AutocompleteResult? by mutableStateOf(null)

    /** Whether [suggestion] is in use: shown after the typed text and possible to accept. */
    var useSuggestion: Boolean by mutableStateOf(true)

    /**
     * Whether the suggestion is left out of the shown text. It is while the keyboard works with the text, so that the
     * keyboard only ever reads and edits what was typed.
     */
    var isSuggestionHiddenFromKeyboard: Boolean by mutableStateOf(false)
        private set

    /** Runs [block], a call of the keyboard, with the suggestion left out of the shown text. */
    fun <T> withSuggestionHiddenFromKeyboard(block: () -> T): T {
        if (suggestion == null) {
            return block()
        }

        val wasHidden = isSuggestionHiddenFromKeyboard
        isSuggestionHiddenFromKeyboard = true
        try {
            return block()
        } finally {
            isSuggestionHiddenFromKeyboard = wasHidden
        }
    }

    /** Called for every edit of the text made through the text field. */
    var onUrlEdit: (BrowserToolbarQuery) -> Unit by mutableStateOf({})

    private val pendingQueries = PendingQueries(textFieldState.text.toString())

    /** The typed text. */
    val text: String
        get() = textFieldState.text.toString()

    /** The text of [suggestion], if it is in use and continues the typed text. */
    val acceptableSuggestion: String?
        get() = suggestion?.text?.takeIf { isCurrentSuggestionValid(text, it, useSuggestion) }

    /** Reports [edit] as made through the text field. */
    fun reportEdit(edit: BrowserToolbarQuery) {
        pendingQueries.add(edit.current)
        onUrlEdit(edit)
    }

    /** Shows [query] instead of the typed text, if it is a change from outside of the text field. */
    fun applyQuery(query: String) {
        if (pendingQueries.isOutsideChange(query, text)) {
            textFieldState.edit {
                replace(0, length, query)
                selection = TextRange(query.length)
            }
        }
    }

    /** Replaces the selected text with [pastedText]. */
    fun paste(pastedText: String) {
        reportEdit(textFieldState.paste(pastedText))
    }

    /**
     * Makes the suggestion the typed text, if it can be accepted.
     *
     * @param selectAll Whether to select the whole text afterwards instead of placing the cursor at its end.
     * @return Whether the suggestion was accepted.
     */
    fun acceptSuggestion(selectAll: Boolean = false): Boolean {
        val suggestionText = acceptableSuggestion ?: return false
        reportEdit(BrowserToolbarQuery(previous = text, current = suggestionText))
        textFieldState.edit {
            replace(0, length, suggestionText)
            selection =
                when (selectAll) {
                    true -> TextRange(0, suggestionText.length)
                    false -> TextRange(suggestionText.length)
                }
        }
        return true
    }
}

/**
 * The queries reported by the text field and not yet received back as its query.
 *
 * Receiving one of them means that an older edit of the text field is only now catching up with it, not that the query
 * was changed from outside of the text field.
 */
@VisibleForTesting
internal class PendingQueries(initialText: String) {
    private val queries = ArrayDeque<String>().apply { add(initialText) }

    /** Remembers [query] as reported by the text field. */
    fun add(query: String) {
        queries.addLast(query)
        if (queries.size > MAX_PENDING_QUERIES) {
            queries.removeFirst()
        }
    }

    /**
     * Returns whether the received [query] is a change from outside of the text field, to be shown instead of the
     * current [text].
     */
    fun isOutsideChange(query: String, text: String): Boolean {
        if (query == text) {
            queries.clear()
            return false
        }

        val index = queries.indexOf(query)
        if (index == -1) {
            queries.clear()
            return true
        }

        repeat(index + 1) { queries.removeFirst() }
        return false
    }
}

/**
 * Returns whether the visible [suggestion] is a valid completion of [originalText] that could be committed right now.
 *
 * A suggestion can be accepted when the user has not dismissed it ([shouldUseSuggestion]), when it extends the current
 * text (starts with what is already typed), and when it actually adds new characters beyond what was typed.
 */
internal fun isCurrentSuggestionValid(
    originalText: String,
    suggestion: String?,
    shouldUseSuggestion: Boolean,
) = shouldUseSuggestion && suggestion?.startsWith(originalText) == true && suggestion.length > originalText.length
