/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.autocomplete

import android.content.res.Configuration
import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.tooling.preview.Preview
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusColors
import org.mozilla.focus.ui.theme.focusDimensions

/**
 * State of the add custom autocomplete URL screen.
 *
 * @property domain The URL entered by the user.
 * @property error Error message shown for an invalid [domain], `null` when there is none.
 */
@Immutable data class AutocompleteAddUiState(val domain: String, @param:StringRes val error: Int? = null)

/** Test tags of the add custom autocomplete URL screen. */
object AutocompleteAddTestTags {
    const val DOMAIN = "autocomplete_add_domain"
    const val SAVE = "autocomplete_add_save"
}

/**
 * Screen for adding a custom URL to autocomplete.
 *
 * @param state The [AutocompleteAddUiState] to display.
 * @param onDomainChange Invoked when the URL is edited.
 * @param onSave Invoked when the keyboard's "Go" action is used, to save the URL.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun AutocompleteAddScreen(
    state: AutocompleteAddUiState,
    onDomainChange: (String) -> Unit,
    onSave: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val focusRequester = remember { FocusRequester() }
    val keyboardController = LocalSoftwareKeyboardController.current

    LaunchedEffect(Unit) {
        focusRequester.requestFocus()
        keyboardController?.show()
    }

    Column(
        modifier =
            modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(focusDimensions.paddingSmall)
                .semantics { testTagsAsResourceId = true }
    ) {
        Text(
            text = stringResource(R.string.preference_autocomplete_add_title),
            color = MaterialTheme.colorScheme.primary,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.fillMaxWidth().padding(horizontal = focusDimensions.paddingSmall),
        )
        DomainTextField(
            value = state.domain,
            onValueChange = onDomainChange,
            onGo = onSave,
            error = state.error,
            modifier =
                Modifier.padding(vertical = focusDimensions.paddingSmall)
                    .focusRequester(focusRequester)
                    .testTag(AutocompleteAddTestTags.DOMAIN),
        )
        Text(
            text = stringResource(R.string.preference_autocomplete_add_example2),
            color = focusColors.settingsTextSummaryColor,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.fillMaxWidth().padding(horizontal = focusDimensions.paddingSmall),
        )
    }
}

/**
 * Top app bar actions of the add custom autocomplete URL screen.
 *
 * @param onSaveClick Invoked when the save action is clicked.
 * @param modifier Optional [Modifier] to be applied to the actions.
 */
@Composable
fun AutocompleteAddActions(onSaveClick: () -> Unit, modifier: Modifier = Modifier) {
    TextButton(
        onClick = onSaveClick,
        colors = ButtonDefaults.textButtonColors(contentColor = focusColors.toolbarColor),
        modifier = modifier.semantics { testTagsAsResourceId = true }.testTag(AutocompleteAddTestTags.SAVE),
    ) {
        Text(text = stringResource(R.string.action_save))
    }
}

@Composable
private fun DomainTextField(
    value: String,
    onValueChange: (String) -> Unit,
    onGo: () -> Unit,
    @StringRes error: Int?,
    modifier: Modifier = Modifier,
) {
    val textColor = colorResource(R.color.primaryText)
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.fillMaxWidth(),
        placeholder = { Text(text = stringResource(R.string.preference_autocomplete_add_hint)) },
        supportingText = error?.let { { Text(text = stringResource(it)) } },
        isError = error != null,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go),
        keyboardActions = KeyboardActions(onGo = { onGo() }),
        singleLine = true,
        colors =
            OutlinedTextFieldDefaults.colors(
                focusedTextColor = textColor,
                unfocusedTextColor = textColor,
                focusedBorderColor = MaterialTheme.colorScheme.primary,
                focusedPlaceholderColor = focusColors.settingsTextSummaryColor,
                unfocusedPlaceholderColor = focusColors.settingsTextSummaryColor,
                cursorColor = MaterialTheme.colorScheme.primary,
            ),
    )
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun AutocompleteAddScreenEmptyPreview() {
    AutocompleteAddScreenSample(AutocompleteAddUiState(domain = ""))
}

@Preview(name = "error light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "error dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun AutocompleteAddScreenErrorPreview() {
    AutocompleteAddScreenSample(
        AutocompleteAddUiState(domain = "mozilla.org", error = R.string.preference_autocomplete_duplicate_url_error)
    )
}

@Composable
private fun AutocompleteAddScreenSample(state: AutocompleteAddUiState) {
    FocusTheme {
        Column(modifier = Modifier.background(colorResource(R.color.settings_background))) {
            Row(modifier = Modifier.align(Alignment.End)) { AutocompleteAddActions(onSaveClick = {}) }
            AutocompleteAddScreen(state = state, onDomainChange = {}, onSave = {})
        }
    }
}
