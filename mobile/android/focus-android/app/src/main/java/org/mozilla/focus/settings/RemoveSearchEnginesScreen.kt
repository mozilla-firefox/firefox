/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusColors
import org.mozilla.focus.ui.theme.focusDimensions
import org.mozilla.focus.ui.theme.focusTypography

private val RowMinHeight = 48.dp
private val RowVerticalPadding = 8.dp
private val IconTextGap = 32.dp

/**
 * State of the remove search engines screen.
 *
 * @property engines The installed search engines, in display order.
 * @property defaultEngineId Identifier of the selected or default search engine, which can't be removed.
 * @property checkedEngineIds Identifiers of the search engines checked for removal.
 */
@Immutable
data class RemoveSearchEnginesUiState(
    val engines: List<SearchEngineItem>,
    val defaultEngineId: String?,
    val checkedEngineIds: Set<String>,
)

/** Test tags of the remove search engines screen. */
object RemoveSearchEnginesTestTags {
    const val LIST = "remove_search_engines_list"
    const val ENGINE_ROW = "remove_search_engines_engine"
    const val DELETE = "remove_search_engines_delete"
}

/**
 * Screen listing the installed search engines, allowing to check the ones to remove.
 *
 * @param state The [RemoveSearchEnginesUiState] to display.
 * @param onEngineCheckedChange Invoked with the identifier of the toggled search engine and its new checked state.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun RemoveSearchEnginesScreen(
    state: RemoveSearchEnginesUiState,
    onEngineCheckedChange: (engineId: String, checked: Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    LazyColumn(
        modifier =
            modifier.fillMaxSize().testTag(RemoveSearchEnginesTestTags.LIST).semantics {
                testTagsAsResourceId = true
            },
        contentPadding = PaddingValues(top = RowVerticalPadding),
    ) {
        items(state.engines, key = { it.id }) { engine ->
            SearchEngineCheckboxRow(
                engine = engine,
                checked = engine.id in state.checkedEngineIds,
                isDefault = engine.id == state.defaultEngineId,
                onCheckedChange = { checked -> onEngineCheckedChange(engine.id, checked) },
            )
        }
    }
}

/**
 * Delete action of the remove search engines screen.
 *
 * @param enabled Whether the action can be clicked.
 * @param onClick Invoked when the action is clicked.
 * @param modifier Optional [Modifier] to be applied to the action.
 */
@Composable
fun DeleteSearchEnginesAction(
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    TopBarIconAction(
        iconRes = iconsR.drawable.mozac_ic_delete_24,
        contentDescription = stringResource(R.string.preference_search_remove),
        onClick = onClick,
        modifier = modifier.semantics { testTagsAsResourceId = true }.testTag(RemoveSearchEnginesTestTags.DELETE),
        enabled = enabled,
    )
}

@Composable
private fun SearchEngineCheckboxRow(
    engine: SearchEngineItem,
    checked: Boolean,
    isDefault: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    val disabledOverlayColor = colorResource(R.color.preference_row_disabled)
    Row(
        modifier =
            Modifier.fillMaxWidth()
                .then(
                    if (isDefault) {
                        Modifier.drawWithContent {
                            drawContent()
                            drawRect(disabledOverlayColor)
                        }
                    } else {
                        Modifier
                    }
                )
                .toggleable(
                    value = checked,
                    enabled = !isDefault,
                    role = Role.Checkbox,
                    onValueChange = onCheckedChange,
                )
                .testTag(RemoveSearchEnginesTestTags.ENGINE_ROW)
                .heightIn(min = RowMinHeight)
                .padding(horizontal = focusDimensions.paddingDefault, vertical = RowVerticalPadding),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SearchEngineIcon(icon = engine.icon)
        Spacer(modifier = Modifier.width(IconTextGap))
        Text(
            text = engine.name,
            style = focusTypography.preferenceTitle,
            color = colorResource(R.color.primaryText),
            modifier = Modifier.weight(1f),
        )
        Checkbox(
            checked = checked,
            onCheckedChange = null,
            enabled = !isDefault,
            colors =
                CheckboxDefaults.colors(
                    checkedColor = MaterialTheme.colorScheme.primary,
                    uncheckedColor = focusColors.settingsTextSummaryColor,
                ),
        )
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun RemoveSearchEnginesScreenPreviewLight() {
    FocusTheme { RemoveSearchEnginesScreenSample() }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun RemoveSearchEnginesScreenPreviewDark() {
    FocusTheme { RemoveSearchEnginesScreenSample() }
}

@Composable
private fun RemoveSearchEnginesScreenSample() {
    val icon = ImageBitmap(width = 24, height = 24)
    RemoveSearchEnginesScreen(
        state =
            RemoveSearchEnginesUiState(
                engines =
                    listOf("Google", "Bing", "DuckDuckGo", "Wikipedia").map {
                        SearchEngineItem(id = it.lowercase(), name = it, icon = icon)
                    },
                defaultEngineId = "google",
                checkedEngineIds = setOf("bing", "wikipedia"),
            ),
        onEngineCheckedChange = { _, _ -> },
        modifier = Modifier.background(colorResource(R.color.settings_background)),
    )
}

@Preview(name = "actions light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "actions dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun DeleteSearchEnginesActionPreview() {
    FocusTheme {
        Row(modifier = Modifier.background(colorResource(R.color.settings_background))) {
            DeleteSearchEnginesAction(enabled = true, onClick = {})
            DeleteSearchEnginesAction(enabled = false, onClick = {})
        }
    }
}
