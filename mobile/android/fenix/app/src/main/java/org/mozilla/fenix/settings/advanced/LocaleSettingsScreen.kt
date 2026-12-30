/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.advanced

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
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
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.list.IconListItem
import mozilla.components.compose.base.theme.PreviewThemeProvider
import mozilla.components.compose.base.theme.Theme
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

internal const val LOCALE_LIST_TEST_TAG = "locale_list"

/**
 * Settings screen listing the locales the application can be displayed in.
 *
 * @param state The [LocaleSettingsState] to display.
 * @param isSystemDefaultSelected Whether the app currently follows the device language.
 * @param interactor [LocaleSettingsViewInteractor] notified when a locale is selected.
 */
@Composable
internal fun LocaleSettingsScreen(
    state: LocaleSettingsState,
    isSystemDefaultSelected: Boolean,
    interactor: LocaleSettingsViewInteractor,
) {
    Surface {
        LazyColumn(modifier = Modifier.fillMaxSize().testTag(LOCALE_LIST_TEST_TAG)) {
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

@FlexibleWindowPreview
@Composable
private fun LocaleSettingsScreenPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    val locales = listOf(Locale.US, Locale.US, Locale.FRANCE, Locale.forLanguageTag("zh-CN"))

    FirefoxTheme(theme) {
        LocaleSettingsScreen(
            state =
                LocaleSettingsState(
                    localeList = locales,
                    searchedLocaleList = locales,
                    selectedLocale = Locale.FRANCE,
                ),
            isSystemDefaultSelected = false,
            interactor =
                object : LocaleSettingsViewInteractor {
                    override fun onLocaleSelected(locale: Locale) = Unit

                    override fun onDefaultLocaleSelected() = Unit

                    override fun onSearchQueryTyped(query: String) = Unit
                },
        )
    }
}
