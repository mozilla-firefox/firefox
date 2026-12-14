/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso.debug

import mozilla.components.feature.enterprise.store.ActionLogMiddleware
import mozilla.components.support.base.log.Log
import org.junit.Assert.assertEquals
import org.junit.Test

class EnterpriseSsoActionLogSinkTest {
    private var now = 0L

    @Test
    fun `keeps only the messages of the action log tag`() {
        val sink = EnterpriseSsoActionLogSink(clock = { now })

        now = 10L
        sink.log(Log.Priority.INFO, ActionLogMiddleware.TAG, null, "SignInStarted")
        sink.log(Log.Priority.INFO, "OtherTag", null, "ignored")
        sink.log(Log.Priority.INFO, null, null, "ignored")

        assertEquals(listOf(ActionLogLine(10L, "SignInStarted")), sink.lines.value)
    }

    @Test
    fun `keeps the newest messages when there are more than the maximum`() {
        val sink = EnterpriseSsoActionLogSink(clock = { now }, maxLines = 2)

        (1..3).forEach {
            now = it.toLong()
            sink.log(Log.Priority.INFO, ActionLogMiddleware.TAG, null, "action-$it")
        }

        assertEquals(listOf(ActionLogLine(2L, "action-2"), ActionLogLine(3L, "action-3")), sink.lines.value)
    }
}
