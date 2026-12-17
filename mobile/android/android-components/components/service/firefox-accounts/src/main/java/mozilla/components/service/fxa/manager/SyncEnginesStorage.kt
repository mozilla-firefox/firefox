/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.fxa.manager

import android.content.Context
import androidx.core.content.edit
import mozilla.components.concept.sync.SyncEngine
import mozilla.components.service.fxa.sync.toSyncEngine
import mozilla.components.support.base.log.logger.Logger

/** Storage layer for the enabled/disabled state of [SyncEngine]. */
class SyncEnginesStorage(private val context: Context) {
    companion object {
        const val SYNC_ENGINES_KEY = "syncEngines"
    }

    private val logger = Logger("SyncEnginesStorage")

    /** @return A map describing known enabled/disabled state of [SyncEngine]. */
    fun getStatus(): Map<SyncEngine, Boolean> {
        val resultMap = mutableMapOf<SyncEngine, Boolean>()
        // When adding new SyncEngines, think through implications for default values.
        // See https://github.com/mozilla-mobile/android-components/issues/4557

        // TODO does this need to be reversed? Go through what we have in local storage, and populate
        // result map based on that. reason: we may have "other" engines.
        // this will be empty if `setStatus` was never called.
        storage().all.forEach {
            if (it.value is Boolean) {
                resultMap[it.key.toSyncEngine()] = it.value as Boolean
            }
        }

        return resultMap
    }

    /**
     * Update enabled/disabled state of [engine].
     *
     * @param engine A [SyncEngine] for which to update state.
     * @param status New state.
     */
    internal fun setStatus(engine: SyncEngine, status: Boolean) {
        storage().edit { putBoolean(engine.nativeName, status) }
    }

    /**
     * With per-device engine choices, whether [engine] is enabled on this device. Before this device has made any
     * choices every engine is enabled, and after that, engines without a choice are disabled.
     */
    fun isEnabled(engine: SyncEngine): Boolean {
        val status = getStatus()
        return status[engine] ?: status.isEmpty()
    }

    /**
     * With per-device engine choices, the engines enabled on this device, or `null` if it hasn't made any choices yet.
     */
    fun enabledEngines(): List<SyncEngine>? {
        val status = getStatus()
        return if (status.isEmpty()) null else status.filterValues { it }.keys.toList()
    }

    /**
     * With per-device engine choices, updates the enabled state of [engine]. If this device hasn't made any choices
     * yet, the other engines in [supportedEngines] are recorded as enabled, so only [engine] changes.
     */
    internal fun setDeviceStatus(engine: SyncEngine, status: Boolean, supportedEngines: Set<SyncEngine>) {
        val isFirstChoice = getStatus().isEmpty()
        storage().edit {
            if (isFirstChoice) {
                supportedEngines.forEach { putBoolean(it.nativeName, true) }
            }
            putBoolean(engine.nativeName, status)
        }
    }

    /**
     * With per-device engine choices, adopts the account's choices for [supportedEngines] if this device hasn't made
     * any choices yet: the engines in [declined] are disabled, and all others enabled.
     *
     * Temporary, until the user is asked for their choices before anything is synced.
     */
    internal fun maybeAdoptAccountChoices(declined: Collection<String>, supportedEngines: Set<SyncEngine>) {
        if (getStatus().isNotEmpty()) {
            return
        }
        logger.info("Adopting the account's engine choices, declined: $declined")
        storage().edit {
            supportedEngines.forEach { putBoolean(it.nativeName, !declined.contains(it.nativeName)) }
        }
    }

    /** Clears out any stored [SyncEngine] state. */
    internal fun clear() {
        storage().edit { clear() }
    }

    private fun storage() = context.getSharedPreferences(SYNC_ENGINES_KEY, Context.MODE_PRIVATE)
}
