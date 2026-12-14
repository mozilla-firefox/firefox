/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import mozilla.components.feature.enterprise.store.ActionLogMiddleware
import mozilla.components.support.base.log.Log
import mozilla.components.support.base.log.sink.LogSink

/** Records the messages of [ActionLogMiddleware]. Add it with `Log.addSink()` and call `Log.reset()` after the test. */
class RecordingLogSink : LogSink {
    val actions = mutableListOf<String>()
    val priorities = mutableListOf<Log.Priority>()

    override fun log(priority: Log.Priority, tag: String?, throwable: Throwable?, message: String) {
        if (tag != ActionLogMiddleware.TAG) return
        actions += message
        priorities += priority
    }
}
