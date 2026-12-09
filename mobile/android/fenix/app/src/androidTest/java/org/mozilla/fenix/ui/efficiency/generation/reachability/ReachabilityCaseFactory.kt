/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.generation.reachability

import android.util.Log
import org.mozilla.fenix.ui.efficiency.generation.NavigationTestPlanner
import org.mozilla.fenix.ui.efficiency.generation.ShardUtils
import org.mozilla.fenix.ui.efficiency.generation.toDisplayLabel
import org.mozilla.fenix.ui.efficiency.helpers.TranslationEngineState

object ReachabilityCaseFactory {

    private const val TAG = "ReachabilityCaseFactory"

    /**
     * Per-page navigation gates, keyed by display label. A page listed here is only navigated once its gate holds (see
     * [ReachabilityCase.precondition]). Most pages need none.
     *
     * The Settings "Translations" row is gated on `translationEngine.isEngineSupported`. On the reachability emulator
     * (a bare ARM device that never loads a page) the async engine-support check never resolves within the test window,
     * so the row would never appear. [TranslationEngineState.forceSupported] forces it — see its KDoc.
     */
    private val PRECONDITIONS: Map<String, () -> Boolean> =
        mapOf("SettingsTranslationsPage" to TranslationEngineState::forceSupported)

    fun buildReachabilityCases(runState: String): List<ReachabilityCase> {
        val generatedCases = NavigationTestPlanner.buildReachabilityCases()

        val cases = generatedCases.map { generated ->
            val label = generated.propertyName.toDisplayLabel()
            ReachabilityCase(
                label = label,
                testRailId = "TBD",
                page = generated.page,
                state = runState.ifBlank { "Navigation Reachability" },
                launch = generated.launch,
                precondition = PRECONDITIONS[label] ?: { true },
            )
        }

        Log.i(TAG, "Built ${cases.size} navigation reachability cases.")
        return cases
    }

    fun buildReachabilityCasesForShard(
        runState: String,
        shardIndex: Int,
        shardCount: Int,
    ): List<ReachabilityCase> {
        val allCases = buildReachabilityCases(runState)
        val shardCases =
            ShardUtils.filterForShard(
                items = allCases,
                shardIndex = shardIndex,
                shardCount = shardCount,
            )

        Log.i(
            TAG,
            "Shard $shardIndex/$shardCount contains ${shardCases.size} " +
                "of ${allCases.size} total navigation reachability cases.",
        )

        return shardCases
    }
}
