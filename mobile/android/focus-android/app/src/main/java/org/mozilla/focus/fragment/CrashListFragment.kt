/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.fragment

import android.content.Intent
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.core.net.toUri
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.lib.crash.R as crashR
import mozilla.components.lib.crash.ui.CrashList
import org.mozilla.focus.ext.components
import org.mozilla.focus.settings.BaseComposeFragment

/** Fragment showing list of past crashes. */
class CrashListFragment : BaseComposeFragment() {
    override val titleRes: Int = crashR.string.mozac_lib_crash_activity_title

    @Composable
    override fun Content() {
        AcornTheme(colorScheme = MaterialTheme.colorScheme) {
            CrashList(
                crashReporter = requireContext().components.crashReporter,
                onCrashReportClick = ::openCrashReport,
            )
        }
    }

    /** Opens the crash report at [url] in Focus and closes the current screen. */
    internal fun openCrashReport(url: String) {
        val intent =
            Intent(Intent.ACTION_VIEW).apply {
                data = url.toUri()
                `package` = requireContext().packageName
            }
        startActivity(intent)
        requireActivity().finish()
    }

    companion object {
        const val FRAGMENT_TAG = "crash-list-fragment"
    }
}
