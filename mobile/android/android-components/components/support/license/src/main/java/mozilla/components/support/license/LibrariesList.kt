/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.support.license

import android.content.res.Resources
import android.text.SpannableString
import android.text.style.URLSpan
import android.text.util.Linkify
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialogDefaults
import androidx.compose.material3.BasicAlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.unit.sp
import androidx.core.text.getSpans
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.list.TextListItem
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.base.theme.PreviewThemeProvider
import mozilla.components.compose.base.theme.Theme

/**
 * Displays all the libraries used by the app. Clicking a library shows its license in a dialog.
 *
 * This is a re-implementation of the play-services-oss-licenses library, which cannot be used in OSS builds because it
 * is proprietary and closed-source. It uses Google's gradle plugin to extract the dependencies and their licenses, and
 * displays them to the end-user.
 *
 * @param licenseData Required data from the app that was generated using the OSS license plugin.
 * @param modifier The [Modifier] to be applied to the list.
 */
@Composable
fun LibrariesList(
    licenseData: LicenseData,
    modifier: Modifier = Modifier,
) {
    val resources = LocalResources.current
    val libraries by
        produceState<List<LibraryItem>?>(initialValue = null, licenseData) {
            value = withContext(Dispatchers.IO) { loadLibraries(resources, licenseData) }
        }

    // The list is only composed once loaded, as restoring its scroll position needs the items to be present.
    libraries?.let { LibrariesList(libraries = it, modifier = modifier) }
}

@Composable
internal fun LibrariesList(
    libraries: List<LibraryItem>,
    modifier: Modifier = Modifier,
) {
    var selectedLibraryName by rememberSaveable { mutableStateOf<String?>(null) }

    LazyColumn(modifier = modifier.fillMaxSize()) {
        items(items = libraries, key = { it.name }) { library ->
            TextListItem(
                label = library.name,
                modifier = Modifier.fillMaxWidth(),
                maxLabelLines = Int.MAX_VALUE,
                onClick = { selectedLibraryName = library.name },
            )
        }
    }

    libraries
        .find { it.name == selectedLibraryName }
        ?.let { library ->
            LicenseDialog(library = library, onDismissRequest = { selectedLibraryName = null })
        }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LicenseDialog(
    library: LibraryItem,
    onDismissRequest: () -> Unit,
) {
    val linkColor = MaterialTheme.colorScheme.tertiary
    val license =
        remember(library.license, linkColor) {
            library.license.withWebLinks(
                TextLinkStyles(SpanStyle(color = linkColor, textDecoration = TextDecoration.Underline))
            )
        }

    BasicAlertDialog(onDismissRequest = onDismissRequest) {
        Surface(
            shape = AlertDialogDefaults.shape,
            color = AlertDialogDefaults.containerColor,
            contentColor = AlertDialogDefaults.textContentColor,
            tonalElevation = AlertDialogDefaults.TonalElevation,
        ) {
            Column(modifier = Modifier.padding(AcornTheme.layout.space.static300)) {
                Text(
                    text = library.name,
                    modifier = Modifier.padding(bottom = AcornTheme.layout.space.static200),
                    color = AlertDialogDefaults.titleContentColor,
                    style = AcornTheme.typography.headline5,
                )
                Text(
                    text = license,
                    modifier = Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()),
                    style = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 10.sp),
                )
            }
        }
    }
}

private fun loadLibraries(resources: Resources, licenseData: LicenseData): List<LibraryItem> {
    val licensesData = resources.openRawResource(licenseData.licenses).use { it.readBytes() }
    val metadataLines =
        resources.openRawResource(licenseData.metadata).bufferedReader().use { reader -> reader.readLines() }
    return parseLibraries(licensesData, metadataLines)
}

/** Returns this text with every web URL found by [Linkify] turned into a clickable link. */
internal fun String.withWebLinks(styles: TextLinkStyles? = null): AnnotatedString {
    val spannable = SpannableString(this)
    Linkify.addLinks(spannable, Linkify.WEB_URLS)

    return buildAnnotatedString {
        append(this@withWebLinks)
        spannable.getSpans<URLSpan>().forEach { span ->
            addLink(
                url = LinkAnnotation.Url(url = span.url, styles = styles),
                start = spannable.getSpanStart(span),
                end = spannable.getSpanEnd(span),
            )
        }
    }
}

private val previewLibraries =
    listOf(
        LibraryItem(name = "Apache Commons Lang", license = "https://www.apache.org/licenses/LICENSE-2.0.txt"),
        LibraryItem(name = "Kotlin", license = "https://www.apache.org/licenses/LICENSE-2.0.txt"),
    )

@FlexibleWindowPreview
@Composable
private fun LibrariesListPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    AcornTheme(theme) {
        Surface {
            LibrariesList(libraries = previewLibraries)
        }
    }
}

@FlexibleWindowPreview
@Composable
private fun LicenseDialogPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    AcornTheme(theme) {
        LicenseDialog(library = previewLibraries.first(), onDismissRequest = {})
    }
}
