/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.translations

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.unit.dp
import java.util.Locale
import mozilla.components.compose.base.InfoCard
import mozilla.components.compose.base.InfoType
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.base.list.SwitchListItem
import mozilla.components.compose.base.list.TextListItem
import mozilla.components.compose.base.theme.PreviewThemeProvider
import mozilla.components.compose.base.theme.Theme
import mozilla.components.concept.engine.translate.TranslationError
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * Firefox Translation options bottom sheet dialog.
 *
 * @param translationOptionsList A list of [TranslationSwitchItem]s to display.
 * @param showGlobalSettings Whether to show to global settings entry point or not.
 * @param pageSettingsError Could not load page settings error.
 * @param onBackClicked Invoked when the user clicks on the back button.
 * @param onTranslationSettingsClicked Invoked when the user clicks on the "Translation Settings" button.
 * @param aboutTranslationClicked Invoked when the user clicks on the "About Translation" button.
 */
@Composable
fun TranslationOptionsDialog(
    translationOptionsList: List<TranslationSwitchItem>,
    showGlobalSettings: Boolean,
    pageSettingsError: TranslationError? = null,
    onBackClicked: () -> Unit,
    onTranslationSettingsClicked: () -> Unit,
    aboutTranslationClicked: () -> Unit,
) {
    TranslationOptionsDialogHeader(onBackClicked)

    pageSettingsError?.let {
        TranslationPageSettingsErrorWarning()
    }

    translationOptionsList.forEach { item: TranslationSwitchItem ->
        val translationSwitchItem =
            TranslationSwitchItem(
                type = item.type,
                textLabel = item.textLabel,
                isChecked = item.isChecked,
                isEnabled = item.isEnabled,
                onStateChange = { translationPageSettingsOption, checked ->
                    item.onStateChange.invoke(translationPageSettingsOption, checked)
                },
            )

        TranslationOptions(translationSwitchItem = translationSwitchItem)
    }

    if (showGlobalSettings) {
        TextListItem(
            label = stringResource(id = R.string.translation_option_bottom_sheet_translation_settings),
            modifier = Modifier.wrapContentHeight(),
            onClick = {
                onTranslationSettingsClicked()
            },
        )
    }

    Text(
        text =
            stringResource(
                id = R.string.translation_option_bottom_sheet_about_translations,
                stringResource(R.string.firefox),
            ),
        modifier =
            Modifier.fillMaxWidth()
                .clickable(role = Role.Button) { aboutTranslationClicked() }
                .padding(
                    horizontal = FirefoxTheme.layout.space.dynamic200,
                    vertical = FirefoxTheme.layout.space.static100,
                )
                .defaultMinSize(minHeight = FirefoxTheme.layout.size.static600)
                .wrapContentHeight(),
        style = FirefoxTheme.typography.body1.copy(textDecoration = TextDecoration.Underline),
        color = MaterialTheme.colorScheme.tertiary,
    )

    Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))
}

@Composable
private fun TranslationPageSettingsErrorWarning() {
    val modifier =
        Modifier.fillMaxWidth()
            .padding(
                start = FirefoxTheme.layout.space.dynamic200,
                end = FirefoxTheme.layout.space.dynamic200,
                bottom = FirefoxTheme.layout.space.static200,
            )
            .defaultMinSize(minHeight = 56.dp)
            .wrapContentHeight()

    InfoCard(
        description = stringResource(id = R.string.translation_option_bottom_sheet_error_warning_text),
        type = InfoType.Warning,
        verticalRowAlignment = Alignment.CenterVertically,
        modifier = modifier,
    )
}

@Composable
private fun TranslationOptions(translationSwitchItem: TranslationSwitchItem) {
    SwitchListItem(
        label = translationSwitchItem.textLabel,
        checked = translationSwitchItem.isChecked,
        description =
            if (translationSwitchItem.isChecked) {
                translationSwitchItem.type.descriptionId?.let {
                    stringResource(id = it)
                }
            } else {
                null
            },
        maxDescriptionLines = Int.MAX_VALUE,
        maxLabelLines = Int.MAX_VALUE,
        enabled = translationSwitchItem.isEnabled,
        showSwitchAfter = true,
    ) { checked ->
        translationSwitchItem.onStateChange.invoke(
            translationSwitchItem.type,
            checked,
        )
    }

    if (translationSwitchItem.type.hasDivider) {
        HorizontalDivider(
            Modifier.padding(top = FirefoxTheme.layout.space.static100, bottom = FirefoxTheme.layout.space.static100)
        )
    }
}

@Composable
private fun TranslationOptionsDialogHeader(onBackClicked: () -> Unit) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier =
            Modifier.padding(end = FirefoxTheme.layout.space.static200, start = FirefoxTheme.layout.space.static200)
                .defaultMinSize(minHeight = 56.dp),
    ) {
        IconButton(
            onClick = { onBackClicked() },
            contentDescription = stringResource(R.string.etp_back_button_content_description),
            modifier = Modifier.size(FirefoxTheme.layout.size.static300),
        ) {
            Icon(
                painter = painterResource(id = iconsR.drawable.mozac_ic_back_24),
                contentDescription = null,
            )
        }

        Spacer(modifier = Modifier.width(FirefoxTheme.layout.space.static400))

        Text(
            text = stringResource(id = R.string.translation_option_bottom_sheet_title_heading2),
            modifier = Modifier.weight(1f).semantics { heading() },
            style = FirefoxTheme.typography.headline7,
        )
    }
}

/** Return a list of Translation option switch list item. */
@Composable
fun getTranslationOptionsList(): List<TranslationSwitchItem> {
    return mutableListOf<TranslationSwitchItem>().apply {
        add(
            TranslationSwitchItem(
                type = TranslationPageSettingsOption.AlwaysOfferPopup(),
                textLabel = stringResource(R.string.translation_option_bottom_sheet_always_translate),
                isChecked = false,
                isEnabled = true,
                onStateChange = { _, _ -> },
            )
        )
        add(
            TranslationSwitchItem(
                type = TranslationPageSettingsOption.AlwaysTranslateLanguage(),
                textLabel =
                    stringResource(
                        id = R.string.translation_option_bottom_sheet_always_translate_in_language,
                        formatArgs = arrayOf(Locale.Builder().setLanguage("es").build().displayName),
                    ),
                isChecked = false,
                isEnabled = true,
                onStateChange = { _, _ -> },
            )
        )
        add(
            TranslationSwitchItem(
                type = TranslationPageSettingsOption.NeverTranslateLanguage(),
                textLabel =
                    stringResource(
                        id = R.string.translation_option_bottom_sheet_never_translate_in_language,
                        formatArgs = arrayOf(Locale.Builder().setLanguage("es").build().displayName),
                    ),
                isChecked = true,
                isEnabled = true,
                onStateChange = { _, _ -> },
            )
        )
        add(
            TranslationSwitchItem(
                type = TranslationPageSettingsOption.NeverTranslateSite(),
                textLabel = stringResource(R.string.translation_option_bottom_sheet_never_translate_site),
                isChecked = true,
                isEnabled = true,
                onStateChange = { _, _ -> },
            )
        )
    }
}

@Preview
@Composable
private fun TranslationSettingsPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    FirefoxTheme(theme) {
        Surface {
            Column {
                TranslationOptionsDialog(
                    translationOptionsList = getTranslationOptionsList(),
                    showGlobalSettings = true,
                    onBackClicked = {},
                    onTranslationSettingsClicked = {},
                    aboutTranslationClicked = {},
                )
            }
        }
    }
}
