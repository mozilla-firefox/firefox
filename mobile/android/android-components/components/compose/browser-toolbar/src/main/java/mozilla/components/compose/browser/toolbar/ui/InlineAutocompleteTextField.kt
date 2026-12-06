/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.ui

import android.content.Context
import android.text.Spanned
import android.view.KeyEvent
import android.view.inputmethod.CompletionInfo
import android.view.inputmethod.CorrectionInfo
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.ExtractedText
import android.view.inputmethod.ExtractedTextRequest
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputConnectionWrapper
import android.view.inputmethod.InputMethodManager
import androidx.annotation.DoNotInline
import androidx.annotation.VisibleForTesting
import androidx.compose.foundation.ComposeFoundationFlags
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitLongPressOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.OutputTransformation
import androidx.compose.foundation.text.input.TextFieldBuffer
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.InterceptPlatformTextInput
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalTextToolbar
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.PlatformTextInputInterceptor
import androidx.compose.ui.platform.PlatformTextInputMethodRequest
import androidx.compose.ui.platform.TextToolbar
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.base.theme.autofillText
import mozilla.components.compose.base.theme.selectedText
import mozilla.components.compose.browser.toolbar.concept.BrowserToolbarTestTags.ADDRESSBAR_SEARCH_BOX
import mozilla.components.concept.toolbar.AutocompleteResult
import mozilla.components.support.base.utils.MAX_URI_LENGTH
import mozilla.components.support.ktx.kotlin.trimmed
import mozilla.components.support.utils.SafeUrl

private const val TEXT_SIZE = 15f
private const val MIN_CHAR_COUNT_FOR_MULTILINE = 10_000

/**
 * A text field composable that displays a suggestion inline with the user's input, styled differently to distinguish it
 * from the typed text.
 *
 * @param query The query to show.
 * @param hint Placeholder text tpo show if [query] is empty.
 * @param suggestion The autocomplete suggestion to display. `null` if no suggestion is active.
 * @param showQueryAsPreselected If `true`, the initial query text will be fully selected.
 * @param usePrivateModeQueries If `true`, instructs the keyboard to disable personalized learning, suitable for
 *   private/incognito modes.
 * @param modifier The [Modifier] to be applied to this text field.
 * @param onUrlEdit Callback invoked when the user types or deletes text, providing [BrowserToolbarQuery] with
 *   information about the previous and the new query.
 * @param onUrlCommitted A callback for when the user commits the text via an IME action like "Go".
 */
@Suppress("LongMethod", "CyclomaticComplexMethod", "CognitiveComplexMethod")
@Composable
internal fun InlineAutocompleteTextField(
    query: String,
    hint: String,
    suggestion: AutocompleteResult?,
    showQueryAsPreselected: Boolean,
    usePrivateModeQueries: Boolean,
    modifier: Modifier = Modifier,
    onUrlEdit: (BrowserToolbarQuery) -> Unit = {},
    onUrlCommitted: (String) -> Unit = {},
) {
    // Bound the editable text to a safe maximum to avoid any UX instability.
    val trimmedQuery = query.trimmed()
    val textFieldState =
        rememberTextFieldState(
            initialText = trimmedQuery,
            initialSelection =
                when {
                    showQueryAsPreselected -> TextRange(0, trimmedQuery.length)
                    else -> TextRange(trimmedQuery.length)
                },
        )
    // A single line cannot be laid out by the platform above a certain length,
    // so wrap very long URLs over multiple lines instead.
    // Temporary workaround for https://issuetracker.google.com/issues/527276313.
    val lineLimits =
        remember(trimmedQuery) {
            when (trimmedQuery.length >= MIN_CHAR_COUNT_FOR_MULTILINE) {
                true -> TextFieldLineLimits.MultiLine()
                false -> TextFieldLineLimits.SingleLine
            }
        }
    val state = remember { InlineAutocompleteTextFieldState(textFieldState) }
    state.suggestion = suggestion
    state.onUrlEdit = onUrlEdit

    val focusRequester = remember { FocusRequester() }
    val keyboardController = LocalSoftwareKeyboardController.current

    val suggestionTextColor by rememberUpdatedState(MaterialTheme.colorScheme.onSurface)
    val highlightBackgroundColor by rememberUpdatedState(MaterialTheme.colorScheme.autofillText)

    // Set the text field selection colors locally so that the colors will not be overridden when
    // nested in `MaterialTheme`.
    val textSelectionColors =
        TextSelectionColors(
            handleColor = MaterialTheme.colorScheme.primary,
            backgroundColor = MaterialTheme.colorScheme.selectedText,
        )

    val suggestionBounds = remember { SuggestionBoundsHolder() }
    val deviceLayoutDirection = LocalLayoutDirection.current
    val scrollState = rememberScrollState()

    val context = LocalContext.current
    val localView = LocalView.current
    val inputMethodManager =
        remember(context) {
            context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
        }
    val defaultTextToolbar = LocalTextToolbar.current
    val clipboard = LocalClipboard.current
    val coroutineScope = rememberCoroutineScope()
    val pasteInterceptorToolbar =
        remember(defaultTextToolbar, clipboard) {
            PasteSanitizerTextToolbar(context, defaultTextToolbar, clipboard, coroutineScope) {
                state.paste(it)
            }
        }
    DisposableEffect(Unit) {
        onDispose {
            pasteInterceptorToolbar.hide()
            // Ensure the IME is dismissed if this field leaves composition while still focused,
            // which can otherwise race with the focus-loss handler and leave the keyboard open.
            // Using the InputMethodManager will ensure the IME is hidden regardless of whether the
            // Compose text input session is still active, which `keyboardController.hide()` relies on.
            inputMethodManager.hideSoftInputFromWindow(localView.windowToken, 0)
        }
    }

    // Dismiss the text selection/contextual menu as soon as the user edits the text.
    LaunchedEffect(Unit) {
        snapshotFlow { textFieldState.text.toString() }.collect { pasteInterceptorToolbar.hide() }
    }

    LaunchedEffect(Unit) {
        focusRequester.requestFocus()
    }

    LaunchedEffect(trimmedQuery) {
        state.applyQuery(trimmedQuery)
    }

    LaunchedEffect(suggestion) {
        if (state.useSuggestion) {
            suggestion?.text?.let {
                @Suppress("DEPRECATION") localView.announceForAccessibility(it)
            }
        }
    }

    val textInputInterceptor =
        remember(usePrivateModeQueries) {
            PlatformTextInputInterceptor { request, nextHandler ->
                val modifiedRequest = PlatformTextInputMethodRequest { outAttributes ->
                    val delegate = state.withSuggestionHiddenFromKeyboard {
                        request.createInputConnection(outAttributes)
                    }

                    if (usePrivateModeQueries) {
                        NoPersonalizedLearningHelper.addNoPersonalizedLearning(outAttributes)
                    }

                    AutocompleteInputConnection(delegate, state)
                }

                nextHandler.startInputMethod(modifiedRequest)
            }
        }

    // Always want the text to be entered left to right.
    CompositionLocalProvider(
        LocalLayoutDirection provides LayoutDirection.Ltr,
        LocalTextToolbar provides pasteInterceptorToolbar,
        LocalTextSelectionColors provides textSelectionColors,
    ) {
        // Set incognito mode for the keyboard when needed.
        InterceptPlatformTextInput(interceptor = textInputInterceptor) {
            BasicTextField(
                state = textFieldState,
                modifier =
                    modifier
                        .testTag(ADDRESSBAR_SEARCH_BOX)
                        .fillMaxWidth()
                        .onFocusChanged { focusState ->
                            if (focusState.isFocused) {
                                keyboardController?.show()
                            } else {
                                keyboardController?.hide()
                            }
                        }
                        .focusRequester(focusRequester)
                        .onPreviewKeyEvent { keyEvent ->
                            val isKeyAcceptingSuggestion =
                                keyEvent.type == KeyEventType.KeyUp &&
                                    (keyEvent.key == Key.DirectionRight || keyEvent.key == Key.MoveEnd)
                            if (isKeyAcceptingSuggestion && state.acceptSuggestion()) {
                                val textLength = state.text.length
                                inputMethodManager.updateSelection(localView, textLength, textLength, -1, -1)
                                true
                            } else {
                                false
                            }
                        },
                textStyle =
                    TextStyle(
                        fontSize = TEXT_SIZE.sp,
                        color = MaterialTheme.colorScheme.onSurface,
                        textAlign =
                            when (deviceLayoutDirection) {
                                LayoutDirection.Ltr -> TextAlign.Start
                                LayoutDirection.Rtl -> TextAlign.End
                            },
                    ),
                lineLimits = lineLimits,
                scrollState = scrollState,
                keyboardOptions =
                    KeyboardOptions(
                        showKeyboardOnFocus = true,
                        keyboardType = KeyboardType.Uri,
                        imeAction = ImeAction.Go,
                        autoCorrectEnabled = false,
                    ),
                onKeyboardAction = {
                    keyboardController?.hide()
                    val finalUrl = state.acceptableSuggestion ?: state.text
                    onUrlCommitted(finalUrl)
                },
                inputTransformation = remember { AutocompleteInputTransformation(state) },
                outputTransformation =
                    remember {
                        AutocompleteOutputTransformation(
                            state = state,
                            textColor = { suggestionTextColor },
                            textBackground = { highlightBackgroundColor },
                        )
                    },
                cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                onTextLayout = { layoutResult ->
                    val currentInput = textFieldState.text
                    suggestionBounds.bounds =
                        when (currentInput.isEmpty()) {
                            true -> null
                            false ->
                                try {
                                    layoutResult()?.getBoundingBox(currentInput.length - 1)
                                } catch (_: IllegalArgumentException) {
                                    null
                                }
                        }
                },
                decorator = { innerTextField ->
                    AutocompleteDecorator(
                        hint = hint,
                        state = state,
                        suggestionBounds = suggestionBounds,
                        deviceLayoutDirection = deviceLayoutDirection,
                        innerTextField = innerTextField,
                    )
                },
            )
        }
    }
}

/**
 * Information about the current browser toolbar query.
 *
 * @property current The current query.
 * @property previous The previous query, if any.
 */
data class BrowserToolbarQuery(
    val current: String,
    val previous: String? = null,
)

/** Replaces the selected text with [pastedText] and returns the edit to report. */
internal fun TextFieldState.paste(pastedText: String): BrowserToolbarQuery {
    val previous = text.toString()
    edit { replace(selection.min, selection.max, pastedText) }
    return BrowserToolbarQuery(previous = previous, current = text.toString())
}

/** Helper for removing the suggestion or delete from the user query when backspace is pressed. */
private class AutocompleteInputTransformation(private val state: InlineAutocompleteTextFieldState) :
    InputTransformation {
    override fun TextFieldBuffer.transformInput() {
        val originalText = originalText.toString()
        val newText = asCharSequence().toString()
        val suggestion = state.suggestion?.text

        val isBackspace = originalText.length > newText.length && originalText.startsWith(newText)
        val isSuggestionVisible = isCurrentSuggestionValid(originalText, suggestion, state.useSuggestion)
        val isCursorAtQueryEnd = originalSelection.collapsed && originalSelection.end == originalText.length

        if (isBackspace) {
            state.useSuggestion = false

            val isBackspaceHidingSuggestion = isCursorAtQueryEnd && isSuggestionVisible
            if (isBackspaceHidingSuggestion) {
                // Avoid deleting text, just hide the suggestion.
                revertAllChanges()
            } else {
                // Actually delete text and hide the suggestion.
                state.reportEdit(BrowserToolbarQuery(previous = originalText, current = newText))
            }
        } else {
            if (originalText != newText) {
                state.useSuggestion = true
                state.reportEdit(BrowserToolbarQuery(previous = originalText, current = newText))
            }
        }
    }
}

/** Helper for showing the autocomplete suggestion inline with user's input. */
private class AutocompleteOutputTransformation(
    private val state: InlineAutocompleteTextFieldState,
    private val textColor: () -> Color,
    private val textBackground: () -> Color,
) : OutputTransformation {
    override fun TextFieldBuffer.transformOutput() {
        val userInput = asCharSequence()
        val suggestion = state.suggestion
        val canShowSuggestion = state.useSuggestion && !state.isSuggestionHiddenFromKeyboard
        if (
            !canShowSuggestion ||
                suggestion?.text?.isEmpty() == true ||
                suggestion?.text?.startsWith(userInput) == false
        ) {
            return
        }

        val suffix = suggestion?.text?.removePrefix(userInput) ?: return
        if (suffix.isNotEmpty()) {
            val originalLength = length
            append(suffix)
            addStyle(
                SpanStyle(
                    color = textColor(),
                    background = textBackground(),
                ),
                originalLength,
                length,
            )
        }
    }
}

/**
 * Helper for handling the text shown to the user:
 * - show the current query or hint if query is empty.
 * - dismisses the suggestion if cursor is placed in query.
 * - commits the suggestion if cursor is placed in the suggestion or after it.
 */
@Composable
@Suppress("LongParameterList", "CognitiveComplexMethod")
private fun AutocompleteDecorator(
    hint: String,
    state: InlineAutocompleteTextFieldState,
    suggestionBounds: SuggestionBoundsHolder,
    deviceLayoutDirection: LayoutDirection,
    innerTextField: @Composable () -> Unit,
) {
    // Stop using the suggestion if cursor is moved manually away from the end.
    LaunchedEffect(state.textFieldState) {
        snapshotFlow { state.textFieldState.selection }
            .collectLatest {
                if (it.end != state.textFieldState.text.length) {
                    state.useSuggestion = false
                }
            }
    }

    val isTextEmpty by remember(state) { derivedStateOf { state.textFieldState.text.isEmpty() } }
    Box(
        modifier =
            Modifier.fillMaxWidth()
                // Commit the suggestion when users tap on the outside of the typed in text.
                .pointerInput(state, suggestionBounds) {
                    awaitEachGesture {
                        val downEvent = awaitFirstDown(requireUnconsumed = false)
                        val typedTextEnd = suggestionBounds.bounds?.right
                        if (typedTextEnd != null && typedTextEnd < downEvent.position.x) {
                            // Tapping outside the typed text, to the right, commits the suggestion
                            // and places the cursor at the end.
                            state.acceptSuggestion()
                        } else if (awaitLongPressOrCancellation(downEvent.id) != null) {
                            // A long press over the typed text commits the suggestion and selects the whole URL
                            // so the contextual menu operates on the full text.
                            state.acceptSuggestion(selectAll = true)
                        }
                    }
                },
        contentAlignment =
            when (deviceLayoutDirection) {
                LayoutDirection.Ltr -> Alignment.CenterStart
                LayoutDirection.Rtl -> Alignment.CenterEnd
            },
    ) {
        if (isTextEmpty) {
            Text(
                text = hint,
                style =
                    LocalTextStyle.current.merge(
                        fontSize = TEXT_SIZE.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    ),
                maxLines = 1,
                overflow = TextOverflow.Clip,
            )
        }
        innerTextField()
    }
}

/** Temporary helper for putting the toolbar in incognito mode. See https://issuetracker.google.com/issues/359257538. */
@VisibleForTesting
internal object NoPersonalizedLearningHelper {
    @DoNotInline
    fun addNoPersonalizedLearning(info: EditorInfo) {
        info.imeOptions = info.imeOptions or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
    }
}

/**
 * Mutable holder for the bounds after which the suggestion is shown: those of the last typed character.
 *
 * Read when a gesture happens. It is not observable on purpose, so a new text layout does not recompose anything.
 * Accessed only from the main thread, so no synchronization is needed.
 */
private class SuggestionBoundsHolder {
    var bounds: Rect? = null
}

/**
 * Returns whether an [InputConnection.setSelection] request should be interpreted as the user asking to commit the
 * visible autocomplete suggestion.
 *
 * Keyboards do not see the suggestion, so they cannot move the cursor into it. A cursor-control gesture towards it (eg:
 * Gboard's spacebar swipe) arrives as a request for a collapsed cursor at the end of the real query while the text has
 * not changed, either from a position inside it or again with the cursor already there.
 *
 * [hasTextChangedSinceLastSelection] guards against accepting on selection updates that are merely IME/editor
 * synchronizations after typing or deleting.
 *
 * Callers must independently confirm via [isCurrentSuggestionValid] that there is a suggestion to apply while this
 * function answers only if the user asked to apply the suggestion.
 */
@VisibleForTesting
internal fun shouldAcceptSuggestionOnSelectionUpdate(
    currentTextLength: Int,
    oldSelection: TextRange,
    requestedSelectionStart: Int,
    requestedSelectionEnd: Int,
    hasTextChangedSinceLastSelection: Boolean,
): Boolean {
    val requestedCollapsedCursor = requestedSelectionStart == requestedSelectionEnd

    val requestedCollapsedCursorAtRealTextEnd = requestedCollapsedCursor && requestedSelectionStart == currentTextLength

    // The IME asks for a collapsed cursor at the end of the real text while the text did not change.
    // Gboard's spacebar cursor-control sends this again when the cursor is already at the end:
    // the autocomplete suffix is visual-only, so Gboard cannot move into it as real editable text.
    // Treat it as intent to move right into the visible suffix.
    // A cursor coming from inside the real text matches too, but the suggestion stops being used
    // soon after the cursor leaves the end of the text, so there is usually nothing left to accept.
    val movedToRealTextEnd =
        requestedCollapsedCursorAtRealTextEnd && oldSelection.collapsed && !hasTextChangedSinceLastSelection

    return movedToRealTextEnd
}

/**
 * [InputConnectionWrapper] keeping the autocomplete suggestion away from the keyboard and accepting it when a keyboard
 * asks again for the cursor at the end of the typed text or sends the right arrow key.
 *
 * The suggestion is part of the text shown by the text field, which is also the text Compose gives to the keyboard. A
 * keyboard reading it treats it as typed text, and the positions of its edits no longer match the typed text. So the
 * calls with which the keyboard reads or edits the text are passed on with the suggestion left out. The methods added
 * to [InputConnection] after API 26 need no override: Compose does not pass them on to this wrapper, and their default
 * implementations use the calls overridden here.
 *
 * @param delegate The [InputConnection] this wrapper passes calls on to.
 * @param state The state of the text field the keyboard types in.
 */
@VisibleForTesting
@Suppress("CognitiveComplexMethod", "ReturnCount")
internal class AutocompleteInputConnection(
    delegate: InputConnection,
    private val state: InlineAutocompleteTextFieldState,
) : InputConnectionWrapper(delegate, false) {
    // Some IMEs send DPAD_RIGHT through InputConnection.sendKeyEvent.
    // If we consume ACTION_DOWN to accept the suggestion, we need to also consume
    // the matching ACTION_UP when it arrives on the same InputConnection instance.
    private var consumedRightDpad = false
    private var lastSeenTextForSelection: String? = null

    // The edits of a batch are applied when the batch ends. Until then a cursor request cannot be told apart
    // from the keyboard placing the cursor after its own edit, so accepting the suggestion waits for the end
    // of the batch and happens only if the batch left the text as it was.
    private var batchDepth = 0
    private var textBeforeBatch: String? = null
    private var isAcceptRequestedInBatch = false

    override fun sendKeyEvent(event: KeyEvent): Boolean {
        // This method allows knowing when keyboards like Heliboard want to move the cursor
        // following a swipe right on the space bar.

        if (event.keyCode != KeyEvent.KEYCODE_DPAD_RIGHT) {
            return super.sendKeyEvent(event)
        }

        if (consumedRightDpad && event.action == KeyEvent.ACTION_UP) {
            consumedRightDpad = false
            return true
        }

        if (event.action == KeyEvent.ACTION_DOWN) {
            val text = state.text
            val sel = state.textFieldState.selection
            val cursorAtRealTextEnd = sel.collapsed && sel.end == text.length

            if (cursorAtRealTextEnd && state.acceptSuggestion()) {
                consumedRightDpad = true
                return true
            }
        }

        return super.sendKeyEvent(event)
    }

    override fun setSelection(start: Int, end: Int): Boolean {
        // This method allows knowing when keyboards like Gboard want to move the cursor
        // following a swipe right on the space bar.

        val text = state.text
        val oldSelection = state.textFieldState.selection

        val hasTextChangedSinceLastSelection = lastSeenTextForSelection == null || lastSeenTextForSelection != text
        lastSeenTextForSelection = text

        val shouldAcceptOnSelectionUpdate =
            shouldAcceptSuggestionOnSelectionUpdate(
                currentTextLength = text.length,
                oldSelection = oldSelection,
                requestedSelectionStart = start,
                requestedSelectionEnd = end,
                hasTextChangedSinceLastSelection = hasTextChangedSinceLastSelection,
            )

        if (batchDepth > 0) {
            isAcceptRequestedInBatch = shouldAcceptOnSelectionUpdate && state.acceptableSuggestion != null
        } else if (shouldAcceptOnSelectionUpdate && state.acceptSuggestion()) {
            return true
        }

        return state.withSuggestionHiddenFromKeyboard { super.setSelection(start, end) }
    }

    override fun getTextBeforeCursor(n: Int, flags: Int): CharSequence? = state.withSuggestionHiddenFromKeyboard {
        super.getTextBeforeCursor(n, flags)
    }

    override fun getTextAfterCursor(n: Int, flags: Int): CharSequence? = state.withSuggestionHiddenFromKeyboard {
        super.getTextAfterCursor(n, flags)
    }

    override fun getSelectedText(flags: Int): CharSequence? = state.withSuggestionHiddenFromKeyboard {
        super.getSelectedText(flags)
    }

    override fun getCursorCapsMode(reqModes: Int): Int = state.withSuggestionHiddenFromKeyboard {
        super.getCursorCapsMode(reqModes)
    }

    override fun getExtractedText(request: ExtractedTextRequest?, flags: Int): ExtractedText? =
        state.withSuggestionHiddenFromKeyboard {
            super.getExtractedText(request, flags)
        }

    override fun deleteSurroundingText(beforeLength: Int, afterLength: Int): Boolean =
        state.withSuggestionHiddenFromKeyboard {
            super.deleteSurroundingText(beforeLength, afterLength)
        }

    override fun deleteSurroundingTextInCodePoints(beforeLength: Int, afterLength: Int): Boolean =
        state.withSuggestionHiddenFromKeyboard {
            super.deleteSurroundingTextInCodePoints(beforeLength, afterLength)
        }

    override fun setComposingText(text: CharSequence?, newCursorPosition: Int): Boolean =
        state.withSuggestionHiddenFromKeyboard {
            super.setComposingText(text, newCursorPosition)
        }

    override fun setComposingRegion(start: Int, end: Int): Boolean = state.withSuggestionHiddenFromKeyboard {
        super.setComposingRegion(start, end)
    }

    override fun finishComposingText(): Boolean = state.withSuggestionHiddenFromKeyboard { super.finishComposingText() }

    override fun commitText(text: CharSequence?, newCursorPosition: Int): Boolean =
        state.withSuggestionHiddenFromKeyboard {
            super.commitText(text, newCursorPosition)
        }

    override fun commitCompletion(text: CompletionInfo?): Boolean = state.withSuggestionHiddenFromKeyboard {
        super.commitCompletion(text)
    }

    override fun commitCorrection(correctionInfo: CorrectionInfo?): Boolean = state.withSuggestionHiddenFromKeyboard {
        super.commitCorrection(correctionInfo)
    }

    override fun performContextMenuAction(id: Int): Boolean = state.withSuggestionHiddenFromKeyboard {
        super.performContextMenuAction(id)
    }

    override fun beginBatchEdit(): Boolean {
        if (batchDepth == 0) {
            textBeforeBatch = state.text
        }
        batchDepth++
        return state.withSuggestionHiddenFromKeyboard { super.beginBatchEdit() }
    }

    override fun endBatchEdit(): Boolean {
        val isBatchStillOpen = state.withSuggestionHiddenFromKeyboard { super.endBatchEdit() }
        if (batchDepth > 0) {
            batchDepth--
        }
        if (batchDepth == 0) {
            val shouldAccept = isAcceptRequestedInBatch && state.text == textBeforeBatch
            isAcceptRequestedInBatch = false
            textBeforeBatch = null
            if (shouldAccept) {
                state.acceptSuggestion()
            }
        }
        return isBatchStillOpen
    }
}

/** Helper for sanitizing what gets pasted through the contextual menu. */
@OptIn(ExperimentalFoundationApi::class) // for ComposeFoundationFlags
@VisibleForTesting
internal class PasteSanitizerTextToolbar(
    private val context: Context,
    private val delegate: TextToolbar,
    private val clipboard: Clipboard,
    private val scope: CoroutineScope,
    private val handlePaste: (String) -> Unit,
) : TextToolbar {
    init {
        // Temporary workaround for https://issuetracker.google.com/issues/447192728
        ComposeFoundationFlags.isNewContextMenuEnabled = false
    }

    override val status = delegate.status

    override fun hide() = delegate.hide()

    override fun showMenu(
        rect: Rect,
        onCopyRequested: (() -> Unit)?,
        onPasteRequested: (() -> Unit)?,
        onCutRequested: (() -> Unit)?,
        onSelectAllRequested: (() -> Unit)?,
        onAutofillRequested: (() -> Unit)?,
    ) {
        delegate.showMenu(
            rect = rect,
            onCopyRequested = onCopyRequested,
            onPasteRequested = sanitizedPasteAction(onPasteRequested),
            onCutRequested = onCutRequested,
            onSelectAllRequested = onSelectAllRequested,
            // Nothing can autofill an address.
            onAutofillRequested = null,
        )
    }

    override fun showMenu(
        rect: Rect,
        onCopyRequested: (() -> Unit)?,
        onPasteRequested: (() -> Unit)?,
        onCutRequested: (() -> Unit)?,
        onSelectAllRequested: (() -> Unit)?,
    ) {
        delegate.showMenu(
            rect = rect,
            onCopyRequested = onCopyRequested,
            onPasteRequested = sanitizedPasteAction(onPasteRequested),
            onCutRequested = onCutRequested,
            onSelectAllRequested = onSelectAllRequested,
        )
    }

    /** Returns a sanitized paste action only when paste is available. */
    private fun sanitizedPasteAction(onPasteRequested: (() -> Unit)?): (() -> Unit)? = onPasteRequested?.let {
        {
            scope.launch {
                handlePaste(sanitizeAvailableTextClip())
            }
        }
    }

    private suspend fun sanitizeAvailableTextClip(): String {
        val originalClip = clipboard.getClipEntry() ?: return ""

        val sb = StringBuilder()
        for (i in 0 until originalClip.clipData.itemCount) {
            val text = originalClip.clipData.getItemAt(i).coerceToText(context)
            val textToBePasted = (text as? Spanned)?.toString() ?: text

            val safeTextToBePasted = SafeUrl.stripUnsafeUrlSchemes(context, textToBePasted)

            if (i >= 1) {
                sb.append("\n")
            }
            sb.append(safeTextToBePasted)
        }

        return sb.toString().take(MAX_URI_LENGTH)
    }
}

@PreviewLightDark
@Composable
private fun InlineAutocompleteTextFieldWithSuggestion() {
    AcornTheme {
        Box(Modifier.background(MaterialTheme.colorScheme.surfaceContainerHighest)) {
            InlineAutocompleteTextField(
                query = "wiki",
                hint = "hint",
                showQueryAsPreselected = false,
                usePrivateModeQueries = false,
                suggestion =
                    AutocompleteResult(
                        "wiki",
                        "wikipedia.org",
                        "https://wikipedia.org",
                        "test",
                        1,
                    ),
            )
        }
    }
}

@PreviewLightDark
@Composable
private fun InlineAutocompleteTextFieldWithNoQuery() {
    AcornTheme {
        Box(Modifier.background(MaterialTheme.colorScheme.surfaceContainerHighest)) {
            InlineAutocompleteTextField(
                query = "",
                hint = "hint",
                showQueryAsPreselected = false,
                usePrivateModeQueries = false,
                suggestion = null,
            )
        }
    }
}
