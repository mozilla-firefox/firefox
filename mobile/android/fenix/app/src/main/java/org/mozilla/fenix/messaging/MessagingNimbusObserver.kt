/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import mozilla.components.service.nimbus.messaging.NimbusMessagingControllerInterface
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction

/**
 * Keeps the messaging state in [AppStore] up to date with Nimbus.
 *
 * Each time the messaging feature is updated while experimentation is enabled, the messages are restored, so that
 * surfaces are evaluated against the current enrollments. This only replaces [MessagingState.messages]. A message
 * already selected for a surface [MessagingState.messageToShow] is kept, even if it is no longer eligible, until that
 * surface is next evaluated.
 *
 * Register [onFeatureUpdated] with `FeatureHolder.addUpdateCallback` of the messaging feature.
 *
 * N.b. [onFeatureUpdated] is invoked by Nimbus (not necessarily on the main thread).
 *
 * @param controller Loads the messages; accessed only when restoring.
 * @param appStore [AppStore] to keep up to date; accessed only when restoring.
 * @param scope Scope in which restores triggered by Nimbus updates run.
 * @param isExperimentationEnabled Evaluated on each feature update; restores triggered by feature updates are skipped
 *   when this returns false.
 */
class MessagingNimbusObserver(
    private val controller: Lazy<NimbusMessagingControllerInterface>,
    private val appStore: Lazy<AppStore>,
    private val scope: CoroutineScope,
    private val isExperimentationEnabled: () -> Boolean,
) {
    private val restoreMutex = Mutex()

    /**
     * Loads the messages and replaces [MessagingState.messages] with them.
     *
     * Restores are serialized, and each one loads and dispatches under the same lock, so a restore that loaded stale
     * messages can never dispatch after a restore that started later.
     *
     * @param source Where the restore comes from, to make it clear in logs and profiles.
     */
    suspend fun restore(source: String? = null) {
        restoreMutex.withLock {
            val messages = controller.value.getMessages()
            appStore.value.dispatch(MessagingAction.UpdateMessages(messages, source))
        }
    }

    /** Restores the messages when the messaging feature is updated, if experimentation is enabled. */
    fun onFeatureUpdated() {
        if (isExperimentationEnabled()) {
            scope.launch { restore(source = SOURCE_NIMBUS) }
        }
    }

    companion object {
        /** The source of a restore when the app starts. */
        const val SOURCE_STARTUP = "startup"

        /** The source of a restore when Nimbus updates the messaging feature. */
        const val SOURCE_NIMBUS = "nimbus"

        /** The source of a restore that QA requests through an ADB-only receiver. */
        const val SOURCE_QA = "qa"
    }
}
