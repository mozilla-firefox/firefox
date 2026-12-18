/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.topsites.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.annotation.FlexibleWindowLightDarkPreview
import mozilla.components.compose.base.button.TextButton
import mozilla.components.compose.base.textfield.TextField
import mozilla.components.feature.top.sites.TopSite
import mozilla.components.support.ktx.kotlin.isUrl
import mozilla.components.support.ktx.kotlin.toNormalizedUrl
import org.mozilla.fenix.R
import org.mozilla.fenix.home.topsites.TopSitesTestTag
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * Dialog for adding a new shortcut.
 *
 * @param onDismiss Invoked when the user dismisses the dialog.
 * @param onConfirm Invoked when the user clicks on "Save" with a valid URL.
 */
@Composable
internal fun AddShortcutDialog(
    onDismiss: () -> Unit,
    onConfirm: (title: String, url: String) -> Unit,
) {
    ShortcutDialog(
        title = stringResource(R.string.homepage_shortcuts_add_website_title),
        initialUrl = "",
        initialName = "",
        onDismiss = onDismiss,
        onConfirm = onConfirm,
    )
}

/**
 * Dialog for editing the title and URL of an existing shortcut.
 *
 * @param topSite The [TopSite] being edited.
 * @param onDismiss Invoked when the user dismisses the dialog.
 * @param onConfirm Invoked when the user clicks on "Save" with a valid URL.
 */
@Composable
internal fun EditShortcutDialog(
    topSite: TopSite,
    onDismiss: () -> Unit,
    onConfirm: (title: String, url: String) -> Unit,
) {
    ShortcutDialog(
        title = stringResource(R.string.top_sites_edit_dialog_title),
        initialUrl = topSite.url,
        initialName = topSite.title.orEmpty(),
        onDismiss = onDismiss,
        onConfirm = onConfirm,
    )
}

/**
 * Dialog used for adding and editing a shortcut.
 *
 * @param title The title of the dialog.
 * @param initialUrl The initial value of the URL field.
 * @param initialName The initial value of the name field.
 * @param onDismiss Invoked when the user dismisses the dialog.
 * @param onConfirm Invoked when the user clicks on "Save" with a valid URL.
 */
@Composable
private fun ShortcutDialog(
    title: String,
    initialUrl: String,
    initialName: String,
    onDismiss: () -> Unit,
    onConfirm: (title: String, url: String) -> Unit,
) {
    var url by remember { mutableStateOf(initialUrl) }
    var shortcutName by remember { mutableStateOf(initialName) }
    var urlError by remember { mutableStateOf(false) }
    val focusRequester = remember { FocusRequester() }

    LaunchedEffect(Unit) {
        focusRequester.requestFocus()
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = title,
                style = FirefoxTheme.typography.headline5,
            )
        },
        text = {
            ShortcutDialogContent(
                url = url,
                urlError = urlError,
                shortcutName = shortcutName,
                focusRequester = focusRequester,
                onUrlChange = {
                    url = it
                    urlError = false
                },
                onTitleChange = { shortcutName = it },
            )
        },
        confirmButton = {
            TextButton(
                text = stringResource(R.string.top_sites_edit_dialog_save),
                onClick = {
                    if (url.isUrl()) {
                        onConfirm(shortcutName, url.toNormalizedUrl())
                    } else {
                        urlError = true
                    }
                },
                enabled = url.isNotBlank(),
                modifier = Modifier.testTag(TopSitesTestTag.SHORTCUT_DIALOG_SAVE),
            )
        },
        dismissButton = {
            TextButton(
                text = stringResource(R.string.top_sites_rename_dialog_cancel),
                onClick = onDismiss,
            )
        },
    )
}

@Composable
private fun ShortcutDialogContent(
    url: String,
    urlError: Boolean,
    shortcutName: String,
    focusRequester: FocusRequester,
    onUrlChange: (String) -> Unit,
    onTitleChange: (String) -> Unit,
) {
    Column {
        TextField(
            value = url,
            onValueChange = onUrlChange,
            placeholder = "",
            errorText = stringResource(R.string.top_sites_edit_dialog_url_error),
            label = stringResource(R.string.top_sites_edit_dialog_url_title),
            isError = urlError,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
            modifier = Modifier.focusRequester(focusRequester).testTag(TopSitesTestTag.SHORTCUT_DIALOG_URL),
        )

        Spacer(modifier = Modifier.height(16.dp))

        TextField(
            value = shortcutName,
            onValueChange = onTitleChange,
            placeholder = "",
            errorText = "",
            label = stringResource(R.string.shortcut_name_hint),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
            modifier = Modifier.testTag(TopSitesTestTag.SHORTCUT_DIALOG_NAME),
        )
    }
}

@Composable
@FlexibleWindowLightDarkPreview
private fun AddShortcutDialogPreview() {
    FirefoxTheme {
        Surface {
            AddShortcutDialog(
                onDismiss = {},
                onConfirm = { _, _ -> },
            )
        }
    }
}

@Composable
@FlexibleWindowLightDarkPreview
private fun EditShortcutDialogPreview() {
    FirefoxTheme {
        Surface {
            EditShortcutDialog(
                topSite =
                    TopSite.Pinned(
                        id = 1L,
                        title = "Mozilla",
                        url = "https://www.mozilla.org",
                        createdAt = 0L,
                    ),
                onDismiss = {},
                onConfirm = { _, _ -> },
            )
        }
    }
}
