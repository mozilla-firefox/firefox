/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.exceptions.trackingprotection.fakes

import mozilla.components.concept.engine.content.blocking.TrackingProtectionException
import org.mozilla.fenix.exceptions.trackingprotection.TrackingProtectionExceptionsInteractor

/** A [TrackingProtectionExceptionsInteractor] for previews and tests that records every interaction it receives. */
internal class FakeTrackingProtectionExceptionsInteractor : TrackingProtectionExceptionsInteractor {
    var deleteAllCount = 0
        private set

    var learnMoreCount = 0
        private set

    var navigateUpCount = 0
        private set

    val deleted = mutableListOf<TrackingProtectionException>()

    override fun onLearnMore() {
        learnMoreCount++
    }

    override fun onNavigateUp() {
        navigateUpCount++
    }

    override fun onDeleteAll() {
        deleteAllCount++
    }

    override fun onDeleteOne(item: TrackingProtectionException) {
        deleted.add(item)
    }
}

/** A [TrackingProtectionException] for previews and tests. */
internal data class FakeTrackingProtectionException(override val url: String) : TrackingProtectionException
