/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.fragment

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.Fragment
import androidx.fragment.compose.content
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.focus.GleanMetrics.CrashReporter
import org.mozilla.focus.ui.theme.FocusTheme

/** Fragment displayed when a crash occurs, allowing the user to report it. */
class CrashReporterFragment : Fragment() {
    var onCloseTabPressed: ((sendCrashReport: Boolean) -> Unit)? = null

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View = content { FocusTheme { CrashReporterContent(onCloseTabClick = ::onCloseTabClicked) } }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        CrashReporter.displayed.record(NoExtras())
    }

    private fun onCloseTabClicked(sendCrashReport: Boolean) {
        CrashReporter.closeReport.record(CrashReporter.CloseReportExtra(sendCrashReport))
        onCloseTabPressed?.invoke(sendCrashReport)
    }

    companion object {
        const val FRAGMENT_TAG = "crash-reporter"

        /**
         * Creates a new instance of the CrashReporterFragment.
         *
         * @return A new instance of CrashReporterFragment.
         */
        fun create() = CrashReporterFragment()
    }
}
