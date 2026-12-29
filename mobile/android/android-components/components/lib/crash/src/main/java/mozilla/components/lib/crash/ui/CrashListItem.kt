/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.crash.ui

import androidx.compose.runtime.Immutable
import mozilla.components.lib.crash.CrashReporter
import mozilla.components.lib.crash.db.CrashWithReports

/**
 * A stored crash, as shown by [CrashList].
 *
 * @property uuid The id of the crash.
 * @property stacktrace The stacktrace of the crash (if this crash was caused by an exception/throwable): otherwise a
 *   string describing the type of crash.
 * @property createdAt Timestamp (in milliseconds) of when the crash happened.
 * @property reports The reports of the crash on the crash reporting services.
 */
@Immutable
data class CrashListItem(
    val uuid: String,
    val stacktrace: String,
    val createdAt: Long,
    val reports: List<Report>,
) {
    /** The first line of [stacktrace], e.g. the exception and its message, or `<native crash>`. */
    val title: String
        get() = stacktrace.lineSequence().first()

    /**
     * A report of the crash on a crash reporting service.
     *
     * @property serviceName The name of the service, or its id if the service isn't configured.
     * @property url The URL of the report on the service, or null if there is none.
     */
    @Immutable data class Report(val serviceName: String, val url: String?)

    /** Returns the plain text representation of the crash that is used when sharing it. */
    fun toShareText(): String = crashShareText(uuid, stacktrace, reports.map { it.serviceName to it.url })
}

/**
 * Returns the plain text representation of a crash that is used when sharing it.
 *
 * @param uuid The id of the crash.
 * @param stacktrace The stacktrace of the crash.
 * @param reports The service name and URL of each report of the crash.
 */
internal fun crashShareText(uuid: String, stacktrace: String, reports: List<Pair<String, String?>>): String =
    StringBuilder()
        .apply {
            append(uuid)
            appendLine()
            append(stacktrace.lineSequence().first())
            appendLine()

            reports.forEach { report ->
                append(" * ${report.first}: ${report.second ?: "<No URL>"}")
                appendLine()
            }

            append("----")
            appendLine()
            append(stacktrace)
            appendLine()
        }
        .toString()

internal fun CrashWithReports.toCrashListItem(reporter: CrashReporter) =
    CrashListItem(
        uuid = crash.uuid,
        stacktrace = crash.stacktrace,
        createdAt = crash.createdAt,
        reports =
            reports.map { entity ->
                val report = entity.toReport(reporter)
                CrashListItem.Report(serviceName = report.serviceName, url = report.url)
            },
    )
