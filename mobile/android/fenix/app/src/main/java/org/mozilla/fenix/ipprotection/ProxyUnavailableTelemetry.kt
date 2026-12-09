/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ipprotection

import mozilla.components.ExperimentalAndroidComponentsApi
import mozilla.components.feature.ipprotection.store.IPProtectionStore
import mozilla.components.support.ktx.kotlin.toSnakeCase
import org.mozilla.fenix.GleanMetrics.Vpn

@OptIn(ExperimentalAndroidComponentsApi::class)
internal fun IPProtectionStore.recordProxyUnavailable() {
    val authProvider = state.currentAuthProvider.name.toSnakeCase()
    Vpn.proxyUnavailable.record(Vpn.ProxyUnavailableExtra(authProvider = authProvider))
}
