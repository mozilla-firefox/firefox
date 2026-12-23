/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.autocomplete

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.mozilla.focus.GleanMetrics.Autocomplete

/**
 * Holds the custom autocomplete URLs shown by [AutocompleteListFragment], removes and reorders them.
 *
 * Each reordering step is saved and recorded on its own, so the saved order always matches the order shown.
 *
 * @param loadDomains Loads the saved URLs, in their autocomplete order.
 * @param saveDomains Saves the given URLs, replacing the saved ones.
 * @param removeDomain Removes the given URL from the saved ones.
 * @param recordRemoval Records the removal of one URL.
 * @param recordReorder Records one reordering step.
 */
internal class AutocompleteListController(
    private val loadDomains: () -> List<String>,
    private val saveDomains: (List<String>) -> Unit,
    private val removeDomain: (String) -> Unit,
    private val recordRemoval: () -> Unit = { Autocomplete.domainRemoved.add() },
    private val recordReorder: () -> Unit = { Autocomplete.listOrderChanged.add() },
) {
    /** The URLs shown, as saved. */
    var domains by mutableStateOf<List<String>>(emptyList())
        private set

    /** Loads the saved URLs. */
    fun load() {
        domains = loadDomains()
    }

    /** Removes [domain]. Ignored if it was already removed. */
    fun remove(domain: String) {
        if (domain !in domains) return
        domains = domains - domain
        removeDomain(domain)
        recordRemoval()
    }

    /**
     * Moves the URL at [from] to [to], shifting the ones between, then saves the order. Ignored for invalid indices.
     */
    fun move(from: Int, to: Int) {
        if (from == to || from !in domains.indices || to !in domains.indices) return
        domains = domains.toMutableList().apply { add(to, removeAt(from)) }
        saveDomains(domains)
        recordReorder()
    }

    /** Moves [domain] up one position. Ignored for the first URL. */
    fun moveUp(domain: String) {
        val index = domains.indexOf(domain)
        if (index > 0) move(index, index - 1)
    }

    /** Moves [domain] down one position. Ignored for the last URL. */
    fun moveDown(domain: String) {
        val index = domains.indexOf(domain)
        if (index in 0 until domains.lastIndex) move(index, index + 1)
    }
}
