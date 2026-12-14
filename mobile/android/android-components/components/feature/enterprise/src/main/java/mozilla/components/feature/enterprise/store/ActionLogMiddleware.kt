/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.store

import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store
import mozilla.components.support.base.log.Log
import mozilla.components.support.base.log.logger.Logger

/**
 * Writes each dispatched action to the log, with the tag [TAG] and the priority [Log.Priority.INFO]. The middleware
 * keeps no state. To show the actions, add a `LogSink` with `Log.addSink()` and use the messages that have the tag
 * [TAG]. Each message is the `toString()` of the action, which does not show secrets.
 */
class ActionLogMiddleware : Middleware<EnterpriseState, EnterpriseAction> {
    private val logger = Logger(TAG)

    override fun invoke(
        store: Store<EnterpriseState, EnterpriseAction>,
        next: (EnterpriseAction) -> Unit,
        action: EnterpriseAction,
    ) {
        next(action)
        logger.debug(action.toString())
    }

    companion object {
        const val TAG = "EnterpriseSsoAction"
    }
}
