/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import android.content.res.Configuration
import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusColors
import org.mozilla.focus.ui.theme.focusDimensions

private const val DISABLED_ALPHA = 0.5f
private val ExampleStartPadding = 5.dp
private val ProgressIndicatorSize = 48.dp

/**
 * State of the manual add search engine screen.
 *
 * @property engineName The search engine name entered by the user.
 * @property searchQuery The search string entered by the user.
 * @property engineNameError Error message shown for an invalid [engineName], `null` when there is none.
 * @property searchQueryError Error message shown for an invalid [searchQuery], `null` when there is none.
 * @property isValidating Whether the search engine is being validated. Inputs are disabled meanwhile.
 * @property showProgress Whether the progress indicator is shown.
 */
@Immutable
data class ManualAddSearchEngineUiState(
    val engineName: String,
    val searchQuery: String,
    @param:StringRes val engineNameError: Int? = null,
    @param:StringRes val searchQueryError: Int? = null,
    val isValidating: Boolean = false,
    val showProgress: Boolean = false,
)

/** Test tags of the manual add search engine screen. */
object ManualAddSearchEngineTestTags {
    const val ENGINE_NAME = "manual_add_search_engine_name"
    const val SEARCH_QUERY = "manual_add_search_engine_query"
    const val PROGRESS = "manual_add_search_engine_progress"
    const val LEARN_MORE = "manual_add_search_engine_learn_more"
    const val SAVE = "manual_add_search_engine_save"
}

/**
 * Screen for manually adding a search engine with a name and a search string.
 *
 * @param state The [ManualAddSearchEngineUiState] to display.
 * @param onEngineNameChange Invoked when the search engine name is edited.
 * @param onSearchQueryChange Invoked when the search string is edited.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun ManualAddSearchEngineScreen(
    state: ManualAddSearchEngineUiState,
    onEngineNameChange: (String) -> Unit,
    onSearchQueryChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val engineNameFocusRequester = remember { FocusRequester() }
    val keyboardController = LocalSoftwareKeyboardController.current

    LaunchedEffect(Unit) {
        engineNameFocusRequester.requestFocus()
        keyboardController?.show()
    }

    Column(
        modifier =
            modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(focusDimensions.paddingDefault)
                .alpha(if (state.isValidating) DISABLED_ALPHA else 1f)
                .semantics { testTagsAsResourceId = true }
    ) {
        SearchEngineTextField(
            value = state.engineName,
            onValueChange = onEngineNameChange,
            label = stringResource(R.string.search_add_manually_name_hint),
            error = state.engineNameError,
            enabled = !state.isValidating,
            modifier =
                Modifier.focusRequester(engineNameFocusRequester).testTag(ManualAddSearchEngineTestTags.ENGINE_NAME),
        )
        Spacer(modifier = Modifier.height(focusDimensions.paddingSmall))
        SearchEngineTextField(
            value = state.searchQuery,
            onValueChange = onSearchQueryChange,
            label = stringResource(R.string.search_add_manually_string),
            error = state.searchQueryError,
            enabled = !state.isValidating,
            modifier = Modifier.testTag(ManualAddSearchEngineTestTags.SEARCH_QUERY),
        )
        Text(
            text = stringResource(R.string.search_add_manually_example),
            color = focusColors.settingsTextSummaryColor,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.fillMaxWidth().padding(start = ExampleStartPadding),
        )
        if (state.showProgress) {
            CircularProgressIndicator(
                color = MaterialTheme.colorScheme.primary,
                modifier =
                    Modifier.align(Alignment.CenterHorizontally)
                        .size(ProgressIndicatorSize)
                        .testTag(ManualAddSearchEngineTestTags.PROGRESS),
            )
        }
    }
}

/**
 * Top app bar actions of the manual add search engine screen.
 *
 * @param enabled Whether the actions can be clicked. They are disabled while the search engine is being validated.
 * @param onLearnMoreClick Invoked when the learn more action is clicked.
 * @param onSaveClick Invoked when the save action is clicked.
 * @param modifier Optional [Modifier] to be applied to the actions.
 */
@Composable
fun ManualAddSearchEngineActions(
    enabled: Boolean,
    onLearnMoreClick: () -> Unit,
    onSaveClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.semantics { testTagsAsResourceId = true },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TopBarIconAction(
            iconRes = iconsR.drawable.mozac_ic_information_fill_24,
            contentDescription = stringResource(R.string.preference_autocomplete_learn_more),
            onClick = onLearnMoreClick,
            modifier = Modifier.testTag(ManualAddSearchEngineTestTags.LEARN_MORE),
            enabled = enabled,
        )
        SaveSearchEngineAction(enabled = enabled, onClick = onSaveClick)
    }
}

@Composable
private fun SaveSearchEngineAction(enabled: Boolean, onClick: () -> Unit) {
    TextButton(
        onClick = onClick,
        enabled = enabled,
        colors =
            ButtonDefaults.textButtonColors(
                contentColor = focusColors.toolbarColor,
                disabledContentColor = focusColors.toolbarColor.copy(alpha = MENU_ITEM_DISABLED_ALPHA),
            ),
        modifier = Modifier.testTag(ManualAddSearchEngineTestTags.SAVE),
    ) {
        Text(text = stringResource(R.string.search_add_manually_save))
    }
}

@Composable
private fun SearchEngineTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    @StringRes error: Int?,
    enabled: Boolean,
    modifier: Modifier = Modifier,
) {
    val textColor = colorResource(R.color.primaryText)
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.fillMaxWidth(),
        enabled = enabled,
        label = { Text(text = label) },
        supportingText = error?.let { { Text(text = stringResource(it)) } },
        isError = error != null,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text),
        singleLine = true,
        colors =
            OutlinedTextFieldDefaults.colors(
                focusedTextColor = textColor,
                unfocusedTextColor = textColor,
                focusedBorderColor = MaterialTheme.colorScheme.primary,
                focusedLabelColor = MaterialTheme.colorScheme.primary,
                unfocusedLabelColor = focusColors.settingsTextSummaryColor,
                cursorColor = MaterialTheme.colorScheme.primary,
            ),
    )
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun ManualAddSearchEngineScreenEmptyPreview() {
    ManualAddSearchEngineScreenSample(ManualAddSearchEngineUiState(engineName = "", searchQuery = ""))
}

@Preview(name = "errors light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "errors dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun ManualAddSearchEngineScreenErrorsPreview() {
    ManualAddSearchEngineScreenSample(
        ManualAddSearchEngineUiState(
            engineName = "Google",
            searchQuery = "example.com/search",
            engineNameError = R.string.search_add_error_duplicate_name,
            searchQueryError = R.string.search_add_error_format,
        )
    )
}

@Preview(name = "validating light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "validating dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun ManualAddSearchEngineScreenValidatingPreview() {
    ManualAddSearchEngineScreenSample(
        ManualAddSearchEngineUiState(
            engineName = "Example",
            searchQuery = "https://example.com/search?q=%s",
            isValidating = true,
            showProgress = true,
        )
    )
}

@Composable
private fun ManualAddSearchEngineScreenSample(state: ManualAddSearchEngineUiState) {
    FocusTheme {
        Column(modifier = Modifier.background(colorResource(R.color.settings_background))) {
            Row(modifier = Modifier.align(Alignment.End)) {
                ManualAddSearchEngineActions(
                    enabled = !state.isValidating,
                    onLearnMoreClick = {},
                    onSaveClick = {},
                )
            }
            ManualAddSearchEngineScreen(state = state, onEngineNameChange = {}, onSearchQueryChange = {})
        }
    }
}
