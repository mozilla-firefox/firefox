/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso.debug

/**
 * The text that [EnterpriseSsoDebugScreen] shows.
 *
 * @property consoleUrl the text of the console address field.
 * @property email the text of the email field.
 * @property session the text of the "Session" section.
 * @property response the text of the "Last console response" section.
 * @property posture the text of the "Last posture sent" section.
 * @property actionLog the text of the "Dispatched actions" section.
 */
internal data class EnterpriseSsoDebugState(
    val consoleUrl: String,
    val email: String,
    val session: String,
    val response: String,
    val posture: String,
    val actionLog: String,
)

/** A button of [EnterpriseSsoDebugScreen]. */
internal data class DebugAction(val label: String, val onClick: () -> Unit)
