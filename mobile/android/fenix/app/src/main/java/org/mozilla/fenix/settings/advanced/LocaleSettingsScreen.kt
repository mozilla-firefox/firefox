/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.advanced

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSearchBarState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CollectionItemInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.collectionItemInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.PreviewParameter
import java.util.Locale
import mozilla.components.compose.base.R as composeBaseR
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.base.list.IconListItem
import mozilla.components.compose.base.searchbar.TopSearchBar
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.compose.base.topappbar.TopAppBar
import mozilla.components.compose.base.topappbar.TopAppBarIconButton
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

internal const val LOCALE_LIST_TEST_TAG = "locale_list"

/**
 * Settings screen listing the locales the application can be displayed in.
 *
 * @param state The [LocaleSettingsState] to display.
 * @param isSystemDefaultSelected Whether the app currently follows the device language.
 * @param interactor [LocaleSettingsViewInteractor] notified of the user interactions.
 */
@Composable
internal fun LocaleSettingsScreen(
    state: LocaleSettingsState,
    isSystemDefaultSelected: Boolean,
    interactor: LocaleSettingsViewInteractor,
) {
    BackHandler(enabled = state.searchQuery != null, onBack = interactor::onSearchClosed)

    Scaffold(
        topBar = {
            if (state.searchQuery == null) {
                TopAppBar(
                    title = stringResource(R.string.preferences_language),
                    onNavigateUp = interactor::onNavigateUp,
                    trailingActions = {
                        TopAppBarIconButton(
                            iconRes = iconsR.drawable.mozac_ic_search_24,
                            contentDescription = stringResource(R.string.locale_search_hint),
                            onClick = interactor::onSearchOpened,
                        )
                    },
                )
            } else {
                LocaleSearchBar(query = state.searchQuery, interactor = interactor)
            }
        },
        contentWindowInsets = WindowInsets(),
    ) { paddingValues ->
        LazyColumn(modifier = Modifier.padding(paddingValues).fillMaxSize().testTag(LOCALE_LIST_TEST_TAG)) {
            itemsIndexed(state.searchedLocaleList) { index, locale ->
                val isDefault = index == 0
                val isSelected =
                    isLocaleSelected(
                        locale = locale,
                        selectedLocale = state.selectedLocale,
                        isDefault = isDefault,
                        isSystemDefaultSelected = isSystemDefaultSelected,
                    )

                if (isDefault) {
                    LocaleListItem(
                        title = stringResource(R.string.default_locale_text),
                        subtitle = locale.toSystemLocaleSubtitle(),
                        index = index,
                        isSelected = isSelected,
                        onClick = interactor::onDefaultLocaleSelected,
                    )
                } else {
                    val displayText = locale.toLocaleDisplayText()
                    LocaleListItem(
                        title = displayText.title,
                        subtitle = displayText.subtitle,
                        index = index,
                        isSelected = isSelected,
                        onClick = { interactor.onLocaleSelected(locale) },
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LocaleSearchBar(query: String, interactor: LocaleSettingsViewInteractor) {
    var expanded by remember { mutableStateOf(true) }
    val focusRequester = remember { FocusRequester() }
    val focusManager = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current

    LaunchedEffect(Unit) { focusRequester.requestFocus() }

    TopSearchBar(
        state = rememberSearchBarState(),
        modifier = Modifier.focusRequester(focusRequester),
        query = query,
        onQueryChange = interactor::onSearchQueryTyped,
        onSearch = {
            focusManager.clearFocus()
            keyboardController?.hide()
        },
        expanded = expanded,
        onExpandedChange = { expanded = it },
        placeholder = { Text(stringResource(R.string.locale_search_hint)) },
        leadingIcon = {
            IconButton(
                onClick = interactor::onSearchClosed,
                contentDescription =
                    stringResource(composeBaseR.string.mozac_compose_base_search_bar_close_content_description),
            ) {
                Icon(painter = painterResource(iconsR.drawable.mozac_ic_back_24), contentDescription = null)
            }
        },
        windowInsets = WindowInsets(),
    )
}

@Composable
private fun LocaleListItem(
    title: String,
    subtitle: String,
    index: Int,
    isSelected: Boolean,
    onClick: () -> Unit,
) {
    IconListItem(
        label = title,
        modifier =
            Modifier.semantics {
                role = Role.RadioButton
                selected = isSelected
                collectionItemInfo = CollectionItemInfo(rowIndex = index, rowSpan = 1, columnIndex = 0, columnSpan = 1)
            },
        maxLabelLines = 2,
        description = subtitle,
        maxDescriptionLines = 2,
        onClick = onClick,
        beforeIconPainter = painterResource(iconsR.drawable.mozac_ic_checkmark_24),
        beforeIconTint = if (isSelected) MaterialTheme.colorScheme.onSurface else Color.Transparent,
    )
}

private class LocaleSettingsScreenPreviewParameterProvider :
    ThemedValueProvider<LocaleSettingsState>(
        baseValues =
            sequenceOf(
                LocaleSettingsState(
                    localeList = locales,
                    searchedLocaleList = locales,
                    selectedLocale = Locale.FRANCE,
                ),
                LocaleSettingsState(
                    localeList = locales,
                    searchedLocaleList = locales,
                    selectedLocale = Locale.FRANCE,
                    searchQuery = "",
                ),
                LocaleSettingsState(
                    localeList = locales,
                    searchedLocaleList = listOf(Locale.US, Locale.FRANCE),
                    selectedLocale = Locale.FRANCE,
                    searchQuery = "Fr",
                ),
            ),
        displayNames = listOf("Default", "Search opened", "Search results"),
    ) {
    private companion object {
        val locales = listOf(Locale.US, Locale.US, Locale.FRANCE, Locale.forLanguageTag("zh-CN"))
    }
}

@FlexibleWindowPreview
@Composable
private fun LocaleSettingsScreenPreview(
    @PreviewParameter(LocaleSettingsScreenPreviewParameterProvider::class) state: ThemedValue<LocaleSettingsState>
) {
    FirefoxTheme(state.theme) {
        LocaleSettingsScreen(
            state = state.value,
            isSystemDefaultSelected = false,
            interactor =
                object : LocaleSettingsViewInteractor {
                    override fun onLocaleSelected(locale: Locale) = Unit

                    override fun onDefaultLocaleSelected() = Unit

                    override fun onSearchQueryTyped(query: String) = Unit

                    override fun onSearchOpened() = Unit

                    override fun onSearchClosed() = Unit

                    override fun onNavigateUp() = Unit
                },
        )
    }
}
