/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.autofill.ui

import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store
import org.mozilla.fenix.GleanMetrics.CreditCards

internal class AutofillSettingsTelemetryMiddleware : Middleware<AutofillSettingsState, AutofillSettingsAction> {

    override fun invoke(
        store: Store<AutofillSettingsState, AutofillSettingsAction>,
        next: (AutofillSettingsAction) -> Unit,
        action: AutofillSettingsAction,
    ) {
        next(action)

        when (action) {
            is ChangeSaveSecurityCodesPreference -> {
                CreditCards.settingsSaveCvvToggleChanged.record(
                    CreditCards.SettingsSaveCvvToggleChangedExtra(enabled = action.isChecked)
                )
            }
            else -> Unit
        }
    }
}
