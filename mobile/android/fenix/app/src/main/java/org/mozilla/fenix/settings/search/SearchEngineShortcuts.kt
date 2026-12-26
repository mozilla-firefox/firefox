/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.search

import android.graphics.Bitmap
import android.graphics.Color
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.core.graphics.createBitmap
import mozilla.components.browser.state.search.DefaultSearchEngineProvider
import mozilla.components.browser.state.search.SearchEngine
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.state.SearchState
import mozilla.components.browser.state.state.availableSearchEngines
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.base.menu.DropdownMenu
import mozilla.components.compose.base.menu.MenuItem
import mozilla.components.compose.base.menu.MenuItem.FixedItem.Level
import mozilla.components.compose.base.text.Text
import mozilla.components.compose.base.theme.PreviewThemeProvider
import mozilla.components.compose.base.theme.Theme
import mozilla.components.lib.state.ext.observeAsComposableState
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.compose.settings.SettingsSectionHeader
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * Top-level UI for search shortcuts settings.
 *
 * @param categoryTitle is used for displaying a title above the search shortcut list.
 * @param store [BrowserStore] used to listen for changes to [SearchState].
 * @param onCheckboxClicked Invoked when the user clicks on the checkbox of a search engine item.
 * @param onEditEngineClicked Invoked when the user clicks on the edit item of the three dot menu.
 * @param onDeleteEngineClicked Invoked when the user clicks on the delete item of the three dot menu.
 * @param onAddEngineClicked Invoked when the user clicks on the add search engine button.
 */
@Composable
fun SearchEngineShortcuts(
    categoryTitle: String,
    store: BrowserStore,
    onCheckboxClicked: (SearchEngine, Boolean) -> Unit,
    onEditEngineClicked: (SearchEngine) -> Unit,
    onDeleteEngineClicked: (SearchEngine) -> Unit,
    onAddEngineClicked: () -> Unit,
) {
    val searchState = store.observeAsComposableState { it.search }.value
    val defaultSearchEngineId = DefaultSearchEngineProvider(store).getDefaultSearchEngine()?.id
    val searchEngines =
        with(searchState) {
            (regionSearchEngines + additionalSearchEngines + availableSearchEngines + customSearchEngines).filter {
                it.id != defaultSearchEngineId
            }
        }
    val disabledShortcutsIds = searchState.disabledSearchEngineIds

    Surface {
        LazyColumn(modifier = Modifier.fillMaxSize()) {
            item {
                Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static100))

                Title(title = categoryTitle)

                Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))
            }

            items(
                items = searchEngines,
                key = { engine -> engine.id },
            ) {
                SearchItem(
                    engine = it,
                    name = it.name,
                    isEnabled = !disabledShortcutsIds.contains(it.id),
                    onCheckboxClicked = onCheckboxClicked,
                    onEditEngineClicked = onEditEngineClicked,
                    onDeleteEngineClicked = onDeleteEngineClicked,
                )
            }

            item {
                AddEngineButton(onAddEngineClicked = onAddEngineClicked)
            }
        }
    }
}

/** Test tag to allow automated tests to access search engine shortcut ui elements. */
internal object SearchEngineShortcutsTestTag {
    private const val SHORTCUTS_LIST = "search_engine_shortcuts_list"

    /**
     * The checkbox for [engineName]. The surrounding Row carries no semantics, so every checkbox and name in the list
     * are siblings of one another and a tag is the only way to tell them apart.
     */
    fun checkbox(engineName: String) = "$SHORTCUTS_LIST.checkbox.$engineName"
}

@Composable
private fun Title(title: String) {
    SettingsSectionHeader(
        text = title,
        modifier = Modifier.padding(horizontal = FirefoxTheme.layout.space.static200),
    )
}

@Suppress("LongMethod")
@Composable
private fun SearchItem(
    engine: SearchEngine,
    name: String,
    isEnabled: Boolean,
    onCheckboxClicked: (SearchEngine, Boolean) -> Unit,
    onEditEngineClicked: (SearchEngine) -> Unit,
    onDeleteEngineClicked: (SearchEngine) -> Unit,
) {
    val isMenuExpanded: MutableState<Boolean> = remember { mutableStateOf(false) }

    Row(modifier = Modifier.defaultMinSize(minHeight = 56.dp).padding(start = FirefoxTheme.layout.space.static50)) {
        Checkbox(
            modifier = Modifier.align(Alignment.CenterVertically).testTag(SearchEngineShortcutsTestTag.checkbox(name)),
            checked = isEnabled,
            onCheckedChange = { onCheckboxClicked.invoke(engine, it) },
        )

        Spacer(modifier = Modifier.width(20.dp))

        Image(
            modifier = Modifier.align(Alignment.CenterVertically).size(FirefoxTheme.layout.size.static300),
            bitmap = engine.icon.asImageBitmap(),
            contentDescription =
                stringResource(
                    id = R.string.search_engine_icon_content_description_1,
                    engine.name,
                ),
        )

        Spacer(modifier = Modifier.width(FirefoxTheme.layout.space.static200))

        Text(
            text = name,
            modifier =
                Modifier.align(Alignment.CenterVertically)
                    .padding(vertical = FirefoxTheme.layout.space.static100)
                    .weight(1f),
            style = FirefoxTheme.typography.body1,
        )

        if (engine.type == SearchEngine.Type.CUSTOM) {
            Box(modifier = Modifier.align(Alignment.CenterVertically)) {
                IconButton(
                    onClick = {
                        isMenuExpanded.value = true
                    },
                    contentDescription = stringResource(id = R.string.content_description_menu),
                ) {
                    Icon(
                        painter = painterResource(id = iconsR.drawable.mozac_ic_more_vertical_round_24),
                        contentDescription = null,
                    )

                    DropdownMenu(
                        menuItems =
                            listOf(
                                MenuItem.TextItem(
                                    text = Text.Resource(R.string.search_engine_edit),
                                    level = Level.Critical,
                                    onClick = { onEditEngineClicked(engine) },
                                ),
                                MenuItem.TextItem(
                                    text = Text.Resource(R.string.search_engine_delete),
                                    level = Level.Critical,
                                    onClick = { onDeleteEngineClicked(engine) },
                                ),
                            ),
                        expanded = isMenuExpanded.value,
                        modifier = Modifier,
                        offset = DpOffset(x = 0.dp, y = (-24).dp),
                        onDismissRequest = { isMenuExpanded.value = false },
                    )
                }
            }
        } else {
            Spacer(modifier = Modifier.width(FirefoxTheme.layout.space.static200))
        }
    }
}

@Composable
private fun AddEngineButton(onAddEngineClicked: () -> Unit) {
    Row(
        modifier =
            Modifier.defaultMinSize(minHeight = 56.dp).padding(start = FirefoxTheme.layout.space.static50).clickable {
                onAddEngineClicked()
            }
    ) {
        Spacer(modifier = Modifier.width(68.dp))

        Icon(
            modifier = Modifier.size(FirefoxTheme.layout.size.static300).align(Alignment.CenterVertically),
            painter = painterResource(id = iconsR.drawable.mozac_ic_plus_24),
            contentDescription =
                stringResource(id = R.string.search_engine_add_custom_search_engine_button_content_description),
        )

        Spacer(modifier = Modifier.width(FirefoxTheme.layout.space.static200))

        Text(
            modifier =
                Modifier.align(Alignment.CenterVertically)
                    .padding(vertical = FirefoxTheme.layout.space.static100)
                    .weight(1f),
            text = stringResource(id = R.string.search_engine_add_custom_search_engine_title),
            style = FirefoxTheme.typography.body1,
        )

        Spacer(modifier = Modifier.width(FirefoxTheme.layout.space.static200))
    }
}

private fun generateFakeEnginesList(): List<SearchEngine> {
    return listOf(
        generateFakeEngines("1", "Google"),
        generateFakeEngines("2", "Bing"),
        generateFakeEngines("3", "Bing"),
        generateFakeEngines("4", "DuckDuckGo"),
        generateFakeEngines("5", "Qwant"),
        generateFakeEngines("6", "eBay"),
        generateFakeEngines("7", "Reddit"),
        generateFakeEngines("8", "YouTube"),
        generateFakeEngines("9", "Yandex", SearchEngine.Type.CUSTOM),
    )
}

private fun generateFakeEngines(
    id: String,
    name: String,
    type: SearchEngine.Type = SearchEngine.Type.BUNDLED,
): SearchEngine {
    return SearchEngine(
        id = id,
        name = name,
        icon =
            createBitmap(1, 1, Bitmap.Config.ARGB_8888).apply {
                eraseColor(Color.BLUE)
            },
        type = type,
        isGeneral = true,
    )
}

@FlexibleWindowPreview
@Composable
private fun SearchEngineShortcutsPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    FirefoxTheme(theme) {
        SearchEngineShortcuts(
            categoryTitle = stringResource(id = R.string.preferences_category_engines_in_search_menu),
            store =
                BrowserStore(
                    initialState =
                        BrowserState(
                            search =
                                SearchState(
                                    regionSearchEngines = generateFakeEnginesList(),
                                    disabledSearchEngineIds = listOf("7", "8"),
                                    regionDefaultSearchEngineId = "1",
                                )
                        )
                ),
            onCheckboxClicked = { _, _ -> },
            onEditEngineClicked = {},
            onDeleteEngineClicked = {},
            onAddEngineClicked = {},
        )
    }
}
