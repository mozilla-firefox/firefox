/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusColors
import org.mozilla.focus.ui.theme.focusDimensions
import org.mozilla.focus.ui.theme.focusTypography
import org.mozilla.focus.ui.theme.metropolis

private val RowMinHeight = 48.dp
private val RowVerticalPadding = 12.dp
private val IconTextGap = 32.dp
private val AddIconFrameWidth = 56.dp

/**
 * State of the installed search engines screen.
 *
 * @property engines The installed search engines, in display order.
 * @property selectedEngineId Identifier of the selected or default search engine, if any.
 */
@Immutable
data class InstalledSearchEnginesUiState(
    val engines: List<SearchEngineItem>,
    val selectedEngineId: String?,
)

/** Test tags of the installed search engines screen. */
object InstalledSearchEnginesTestTags {
    const val LIST = "installed_search_engines_list"
    const val ENGINE_ROW = "installed_search_engines_engine"
    const val ADD_ENGINE = "installed_search_engines_add"
    const val OVERFLOW_MENU = "installed_search_engines_overflow"
    const val REMOVE = "installed_search_engines_remove"
    const val RESTORE_DEFAULTS = "installed_search_engines_restore"
}

/**
 * Screen listing the installed search engines, allowing to select the default one.
 *
 * @param state The [InstalledSearchEnginesUiState] to display.
 * @param onEngineClick Invoked with the identifier of the clicked search engine.
 * @param onAddEngineClick Invoked when the "add another search engine" row is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun InstalledSearchEnginesScreen(
    state: InstalledSearchEnginesUiState,
    onEngineClick: (engineId: String) -> Unit,
    onAddEngineClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    LazyColumn(
        modifier =
            modifier.fillMaxSize().selectableGroup().testTag(InstalledSearchEnginesTestTags.LIST).semantics {
                testTagsAsResourceId = true
            }
    ) {
        item { SearchEngineListHeader(stringResource(R.string.preference_select_preferred_engine)) }
        items(state.engines, key = { it.id }) { engine ->
            SearchEngineRadioRow(
                engine = engine,
                selected = engine.id == state.selectedEngineId,
                onClick = { onEngineClick(engine.id) },
            )
        }
        item { AddSearchEngineRow(onClick = onAddEngineClick) }
    }
}

/**
 * Overflow menu of the installed search engines screen.
 *
 * @param canRestoreDefaults Whether the "restore default search engines" item is enabled.
 * @param onRemoveClick Invoked when the "remove" item is clicked.
 * @param onRestoreDefaultsClick Invoked when the "restore default search engines" item is clicked.
 * @param modifier Optional [Modifier] to be applied to the overflow button.
 */
@Composable
fun InstalledSearchEnginesMenu(
    canRestoreDefaults: Boolean,
    onRemoveClick: () -> Unit,
    onRestoreDefaultsClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var expanded by remember { mutableStateOf(false) }
    Box(modifier.semantics { testTagsAsResourceId = true }) {
        TopBarIconAction(
            iconRes = iconsR.drawable.mozac_ic_ellipsis_vertical_24,
            contentDescription = stringResource(R.string.content_description_menu),
            onClick = { expanded = true },
            modifier = Modifier.testTag(InstalledSearchEnginesTestTags.OVERFLOW_MENU),
        )
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            modifier = Modifier.background(focusColors.menuBackground).semantics { testTagsAsResourceId = true },
        ) {
            SearchEnginesMenuItem(
                text = stringResource(R.string.preference_search_remove),
                onClick = {
                    expanded = false
                    onRemoveClick()
                },
                modifier = Modifier.testTag(InstalledSearchEnginesTestTags.REMOVE),
            )
            SearchEnginesMenuItem(
                text = stringResource(R.string.preference_search_restore),
                onClick = {
                    expanded = false
                    onRestoreDefaultsClick()
                },
                enabled = canRestoreDefaults,
                modifier = Modifier.testTag(InstalledSearchEnginesTestTags.RESTORE_DEFAULTS),
            )
        }
    }
}

@Composable
private fun SearchEnginesMenuItem(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    DropdownMenuItem(
        text = { Text(text = text) },
        onClick = onClick,
        modifier = modifier,
        enabled = enabled,
        colors = MenuDefaults.itemColors(textColor = focusColors.menuText),
    )
}

@Composable
private fun SearchEngineListHeader(title: String) {
    Text(
        text = title,
        style =
            TextStyle(
                fontFamily = metropolis,
                fontSize = 16.sp,
                lineHeight = 17.sp,
                letterSpacing = 0.48.sp,
                color = focusColors.settingsTextSummaryColor,
            ),
        modifier =
            Modifier.fillMaxWidth()
                .height(RowMinHeight)
                .padding(start = focusDimensions.paddingDefault)
                .wrapContentHeight(Alignment.CenterVertically),
    )
}

@Composable
private fun SearchEngineRadioRow(
    engine: SearchEngineItem,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Row(
        modifier =
            Modifier.fillMaxWidth()
                .selectable(selected = selected, role = Role.RadioButton, onClick = onClick)
                .testTag(InstalledSearchEnginesTestTags.ENGINE_ROW)
                .heightIn(min = RowMinHeight)
                .padding(horizontal = focusDimensions.paddingDefault, vertical = RowVerticalPadding),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SearchEngineIcon(icon = engine.icon)
        Spacer(modifier = Modifier.width(IconTextGap))
        Text(
            text = engine.name,
            style = focusTypography.preferenceTitle,
            color = if (selected) MaterialTheme.colorScheme.primary else colorResource(R.color.primaryText),
        )
    }
}

@Composable
private fun AddSearchEngineRow(onClick: () -> Unit) {
    Row(
        modifier =
            Modifier.fillMaxWidth()
                .clickable(onClick = onClick)
                .testTag(InstalledSearchEnginesTestTags.ADD_ENGINE)
                .heightIn(min = RowMinHeight)
                .padding(horizontal = focusDimensions.paddingDefault, vertical = RowVerticalPadding),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(modifier = Modifier.width(AddIconFrameWidth)) {
            Icon(
                painter = painterResource(iconsR.drawable.mozac_ic_plus_24),
                contentDescription = null,
                tint = focusColors.settingsTextColor,
            )
        }
        Text(
            text = stringResource(R.string.preference_search_add3),
            style = focusTypography.preferenceTitle,
        )
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun InstalledSearchEnginesScreenPreviewLight() {
    FocusTheme { InstalledSearchEnginesScreenSample() }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun InstalledSearchEnginesScreenPreviewDark() {
    FocusTheme { InstalledSearchEnginesScreenSample() }
}

@Composable
private fun InstalledSearchEnginesScreenSample() {
    val icon = ImageBitmap(width = 24, height = 24)
    InstalledSearchEnginesScreen(
        state =
            InstalledSearchEnginesUiState(
                engines =
                    listOf("Google", "Bing", "DuckDuckGo", "Wikipedia").map {
                        SearchEngineItem(id = it.lowercase(), name = it, icon = icon)
                    },
                selectedEngineId = "duckduckgo",
            ),
        onEngineClick = {},
        onAddEngineClick = {},
        modifier = Modifier.background(colorResource(R.color.settings_background)),
    )
}

@Preview(name = "menu light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "menu dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun InstalledSearchEnginesMenuPreview() {
    FocusTheme {
        Row(modifier = Modifier.background(colorResource(R.color.settings_background))) {
            InstalledSearchEnginesMenu(
                canRestoreDefaults = false,
                onRemoveClick = {},
                onRestoreDefaultsClick = {},
            )
        }
    }
}
