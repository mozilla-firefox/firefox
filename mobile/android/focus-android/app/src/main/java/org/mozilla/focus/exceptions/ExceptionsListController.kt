/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.exceptions

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import mozilla.components.concept.engine.content.blocking.TrackingProtectionException
import org.mozilla.focus.GleanMetrics.TrackingProtectionExceptions

/**
 * Holds the tracking protection exceptions shown by [ExceptionsListFragment], and removes them.
 *
 * Once loaded, the exceptions shown are not reloaded after a removal, and lists fetched before a removal are ignored:
 * removals are applied asynchronously, so such a list could still contain the removed exception.
 *
 * @param fetchExceptions Fetches the exceptions and passes them to the given callback.
 * @param removeException Removes the given exception.
 * @param removeAllExceptions Removes all exceptions and calls the given callback once done.
 * @param navigateUp Leaves the screen.
 * @param recordRemoval Records the removal of one exception.
 * @param recordRemoveAll Records the removal of all exceptions, with how many there were.
 */
internal class ExceptionsListController(
    private val fetchExceptions: (onResult: (List<TrackingProtectionException>) -> Unit) -> Unit,
    private val removeException: (TrackingProtectionException) -> Unit,
    private val removeAllExceptions: (onRemoved: () -> Unit) -> Unit,
    private val navigateUp: () -> Unit,
    private val recordRemoval: () -> Unit = {
        TrackingProtectionExceptions.selectedItemsRemoved.record(
            TrackingProtectionExceptions.SelectedItemsRemovedExtra(1)
        )
    },
    private val recordRemoveAll: (count: Int) -> Unit = { count ->
        TrackingProtectionExceptions.allowListCleared.record(TrackingProtectionExceptions.AllowListClearedExtra(count))
    },
) {
    /** The exceptions shown. */
    var exceptions by mutableStateOf<List<TrackingProtectionException>>(emptyList())
        private set

    /** Whether all exceptions are being removed. */
    var isRemovingAll by mutableStateOf(false)
        private set

    private var hasLoaded by mutableStateOf(false)

    /** Whether all exceptions can be removed: once they are loaded, and unless they are already being removed. */
    val canRemoveAll: Boolean
        get() = hasLoaded && !isRemovingAll

    private var hasLeft = false
    private var removalCount = 0

    /**
     * Loads the exceptions, and leaves if there are none, as the privacy settings disable the row opening this screen
     * then.
     */
    fun load() {
        val removalCountAtFetch = removalCount
        fetchExceptions { loaded ->
            if (isRemovingAll || removalCount != removalCountAtFetch) return@fetchExceptions
            exceptions = loaded
            hasLoaded = true
            if (loaded.isEmpty()) leave()
        }
    }

    /** Removes the exception of [item], and leaves once none are left. Ignored while all are being removed. */
    fun remove(item: ExceptionItem) {
        if (isRemovingAll) return
        val exception = exceptions.firstOrNull { it.url == item.url } ?: return
        exceptions = exceptions - exception
        removalCount++
        removeException(exception)
        recordRemoval()
        if (exceptions.isEmpty()) leave()
    }

    /** Removes all exceptions, then leaves. Ignored unless [canRemoveAll]. */
    fun removeAll() {
        if (!canRemoveAll) return
        isRemovingAll = true
        val exceptionsCount = exceptions.size
        removeAllExceptions {
            recordRemoveAll(exceptionsCount)
            leave()
        }
    }

    // Leaves at most once, as a removal and a fetch finishing together could otherwise each navigate up a level.
    private fun leave() {
        if (hasLeft) return
        hasLeft = true
        navigateUp()
    }
}
