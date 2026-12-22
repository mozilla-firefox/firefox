/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.helpers

import org.mozilla.fenix.helpers.ETPPolicy

/**
 * Declares the Enhanced Tracking Protection policy the user already has when the test opens the app.
 *
 * The harness applies it before the activity launches, records it in the run and clears it with the other harness-owned
 * preferences. Only [ETPPolicy.STANDARD] and [ETPPolicy.STRICT] can be declared: STRICT is also pushed to the engine,
 * STANDARD is the policy the reset leaves, and [ETPPolicy.CUSTOM] would only edit preferences, so the engine would not
 * enforce it.
 */
@Target(AnnotationTarget.FUNCTION)
@Retention(AnnotationRetention.RUNTIME)
annotation class WithETP(val policy: ETPPolicy)
