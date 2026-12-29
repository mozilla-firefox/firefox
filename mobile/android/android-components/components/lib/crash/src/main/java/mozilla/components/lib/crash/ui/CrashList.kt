/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.crash.ui

import android.content.Context
import android.content.Intent
import android.text.format.DateUtils
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.flow.Flow
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.lib.crash.CrashReporter
import mozilla.components.lib.crash.R

private const val FOOTER_SEPARATOR = " - "
private const val SHARE_CHOOSER_TITLE = "DisplayableCrash"
private const val SHARE_LINK_TAG = "share"

/**
 * Shows the crashes stored by [crashReporter], newest first, and lets the user share them or open their reports.
 *
 * @param crashReporter The [CrashReporter] whose stored crashes are shown.
 * @param onCrashReportClick Invoked with the URL of a crash report when the user selects it.
 * @param modifier The [Modifier] to be applied to the list.
 */
@Composable
fun CrashList(
    crashReporter: CrashReporter,
    onCrashReportClick: (url: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val crashListItems: Flow<List<CrashListItem>?> = remember(crashReporter) { crashReporter.crashListItems() }
    val crashes by crashListItems.collectAsStateWithLifecycle(initialValue = null)

    CrashList(
        crashes = crashes,
        onShareClick = { crash -> context.shareCrash(crash) },
        onCrashReportClick = onCrashReportClick,
        modifier = modifier,
    )
}

/**
 * Shows a list of crashes, newest first, and lets the user share them or open their reports.
 *
 * @param crashes The crashes to show, or null while they are loading, in which case nothing is shown.
 * @param onShareClick Invoked when the user wants to share a crash.
 * @param onCrashReportClick Invoked with the URL of a crash report when the user selects it.
 * @param modifier The [Modifier] to be applied to the list.
 */
@Composable
fun CrashList(
    crashes: List<CrashListItem>?,
    onShareClick: (CrashListItem) -> Unit,
    onCrashReportClick: (url: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    when {
        crashes == null -> Unit
        crashes.isEmpty() -> EmptyCrashList(modifier = modifier)
        else ->
            LazyColumn(modifier = modifier.fillMaxSize()) {
                items(items = crashes, key = { it.uuid }) { crash ->
                    CrashListRow(
                        crash = crash,
                        onShareClick = { onShareClick(crash) },
                        onCrashReportClick = onCrashReportClick,
                    )
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                }
            }
    }
}

@Composable
private fun EmptyCrashList(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier.fillMaxSize(),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = stringResource(R.string.mozac_lib_crash_no_crashes),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
            style = AcornTheme.typography.body2,
        )
    }
}

@Composable
private fun CrashListRow(
    crash: CrashListItem,
    onShareClick: () -> Unit,
    onCrashReportClick: (url: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxWidth().padding(AcornTheme.layout.space.static50)) {
        CrashListRowText(
            text = AnnotatedString(crash.uuid),
            style = AcornTheme.typography.caption.copy(fontSize = 10.sp),
        )
        CrashListRowText(
            text = AnnotatedString(crash.title),
            style = AcornTheme.typography.body2.copy(fontWeight = FontWeight.Bold),
        )
        CrashListRowText(
            text = crashFooter(crash, onShareClick, onCrashReportClick),
            style = AcornTheme.typography.caption,
        )
    }
}

@Composable
private fun CrashListRowText(text: AnnotatedString, style: TextStyle) {
    Text(
        text = text,
        modifier = Modifier.padding(AcornTheme.layout.space.static25),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        style = style,
    )
}

@Composable
private fun crashFooter(
    crash: CrashListItem,
    onShareClick: () -> Unit,
    onCrashReportClick: (url: String) -> Unit,
): AnnotatedString {
    val context = LocalContext.current
    val time =
        remember(context, crash.createdAt) {
            DateUtils.getRelativeDateTimeString(
                    context,
                    crash.createdAt,
                    DateUtils.MINUTE_IN_MILLIS,
                    DateUtils.WEEK_IN_MILLIS,
                    0,
                )
                .toString()
        }
    val shareLabel = stringResource(R.string.mozac_lib_crash_share)
    val linkStyles =
        TextLinkStyles(
            style =
                SpanStyle(
                    color = MaterialTheme.colorScheme.primary,
                    textDecoration = TextDecoration.Underline,
                )
        )

    return buildAnnotatedString {
        append(time)
        append(FOOTER_SEPARATOR)
        withLink(LinkAnnotation.Clickable(tag = SHARE_LINK_TAG, styles = linkStyles) { onShareClick() }) {
            append(shareLabel)
        }
        if (crash.reports.isNotEmpty()) {
            append(FOOTER_SEPARATOR)
            crash.reports.forEachIndexed { index, report ->
                val url = report.url
                if (url != null) {
                    val link =
                        LinkAnnotation.Clickable(tag = report.serviceName, styles = linkStyles) {
                            onCrashReportClick(url)
                        }
                    withLink(link) { append(report.serviceName) }
                } else {
                    append(report.serviceName)
                }
                if (index < crash.reports.lastIndex) {
                    append(" ")
                }
            }
        }
    }
}

private fun Context.shareCrash(crash: CrashListItem) {
    val intent =
        Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, crash.toShareText())
        }
    startActivity(Intent.createChooser(intent, SHARE_CHOOSER_TITLE))
}

private fun previewCrashes(now: Long = System.currentTimeMillis()) =
    listOf(
        CrashListItem(
            uuid = "15b666ae-fc9d-41d1-a5c0-8af6961a22d4",
            stacktrace =
                "java.lang.RuntimeException: Background crash\n" +
                    "\tat org.mozilla.samples.crash.CrashApplication.onCreate(CrashApplication.kt:42)",
            createdAt = now - 12 * DateUtils.MINUTE_IN_MILLIS,
            reports =
                listOf(
                    CrashListItem.Report(serviceName = "Sentry", url = "https://sentry.example/15b666ae"),
                    CrashListItem.Report(serviceName = "socorro", url = null),
                ),
        ),
        CrashListItem(
            uuid = "9d0f2b8e-3c41-4f7a-8a52-1e6d0c7b4a90",
            stacktrace = "<native crash>",
            createdAt = now - 3 * DateUtils.DAY_IN_MILLIS,
            reports = emptyList(),
        ),
        CrashListItem(
            uuid = "c7e1a3d2-6b5f-4e8c-9a0d-2f4b6c8e1a3d",
            stacktrace =
                "java.lang.IllegalStateException: A very long exception message that does not fit on a single line " +
                    "and has to wrap over several lines of the crash list row",
            createdAt = now - 2 * DateUtils.WEEK_IN_MILLIS,
            reports = listOf(CrashListItem.Report(serviceName = "Sentry", url = "https://sentry.example/c7e1a3d2")),
        ),
    )

@PreviewLightDark
@Composable
private fun CrashListPreview() {
    AcornTheme {
        Surface {
            CrashList(
                crashes = previewCrashes(),
                onShareClick = {},
                onCrashReportClick = {},
            )
        }
    }
}

@PreviewLightDark
@Composable
private fun CrashListEmptyPreview() {
    AcornTheme {
        Surface {
            CrashList(
                crashes = emptyList(),
                onShareClick = {},
                onCrashReportClick = {},
            )
        }
    }
}
