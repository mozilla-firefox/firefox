/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix

import android.window.BackEvent
import android.window.OnBackAnimationCallback
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.navigationevent.NavigationEventDispatcher
import androidx.navigationevent.NavigationEventHandler
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.OnBackInvokedDefaultInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The platform can deliver a back event to a callback after it was unregistered: an onBackStarted already posted to the
 * main looper, or another BackProgressAnimator frame. androidx.navigationevent before 1.2.0 throws an
 * IllegalStateException when that happens (bug 2103149).
 */
@RunWith(AndroidJUnit4::class)
class OnBackInvokedInputTest {

    @Test
    fun `GIVEN a removed input WHEN the platform delivers a late back event THEN it does not throw`() {
        val platformDispatcher = RecordingOnBackInvokedDispatcher()
        val dispatcher = NavigationEventDispatcher()
        dispatcher.addHandler(
            object : NavigationEventHandler<NavigationEventInfo>(NavigationEventInfo.None, isBackEnabled = true) {}
        )
        val input = OnBackInvokedDefaultInput(platformDispatcher)
        dispatcher.addInput(input)
        val callback = platformDispatcher.callback as OnBackAnimationCallback

        dispatcher.removeInput(input)
        callback.onBackStarted(BackEvent(0f, 0f, 0f, BackEvent.EDGE_LEFT))
        callback.onBackProgressed(BackEvent(0f, 0f, 0.5f, BackEvent.EDGE_LEFT))
        callback.onBackCancelled()
    }

    private class RecordingOnBackInvokedDispatcher : OnBackInvokedDispatcher {
        var callback: OnBackInvokedCallback? = null

        override fun registerOnBackInvokedCallback(priority: Int, callback: OnBackInvokedCallback) {
            this.callback = callback
        }

        override fun unregisterOnBackInvokedCallback(callback: OnBackInvokedCallback) = Unit
    }
}
