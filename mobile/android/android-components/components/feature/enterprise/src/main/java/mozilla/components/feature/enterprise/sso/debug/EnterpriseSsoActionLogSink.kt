/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso.debug

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import mozilla.components.feature.enterprise.store.ActionLogMiddleware
import mozilla.components.support.base.log.Log
import mozilla.components.support.base.log.sink.LogSink

/** A log message that [EnterpriseSsoActionLogSink] received at [timeMillis]. */
data class ActionLogLine(val timeMillis: Long, val message: String)

/**
 * Keeps the newest action messages of [ActionLogMiddleware] for [EnterpriseSsoDebugActivity].
 *
 * `Log` has no function to remove a sink. Thus the application adds one instance only, and the debug screens read
 * [lines]. A sink for each screen would stay in `Log` after the screen closes.
 *
 * @param clock gives the current time in milliseconds.
 * @param maxLines the number of newest messages to keep.
 */
class EnterpriseSsoActionLogSink(
    private val clock: () -> Long = System::currentTimeMillis,
    private val maxLines: Int = DEFAULT_MAX_LINES,
) : LogSink {
    private val _lines = MutableStateFlow<List<ActionLogLine>>(emptyList())

    /** The action messages, with the newest at the end. */
    val lines: StateFlow<List<ActionLogLine>> = _lines.asStateFlow()

    override fun log(priority: Log.Priority, tag: String?, throwable: Throwable?, message: String) {
        if (tag != ActionLogMiddleware.TAG) {
            return
        }

        _lines.update { (it + ActionLogLine(clock(), message)).takeLast(maxLines) }
    }

    private companion object {
        const val DEFAULT_MAX_LINES = 100
    }
}
