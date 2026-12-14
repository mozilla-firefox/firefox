/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.store

import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store

/**
 * The [Store] for the enterprise features.
 *
 * Use [EnterpriseSsoMiddleware] for the SSO network requests, and [ActionLogMiddleware] for a debug log.
 */
class EnterpriseStore(
    initialState: EnterpriseState = EnterpriseState(),
    middleware: List<Middleware<EnterpriseState, EnterpriseAction>> = emptyList(),
) : Store<EnterpriseState, EnterpriseAction>(initialState, ::enterpriseReducer, middleware)
