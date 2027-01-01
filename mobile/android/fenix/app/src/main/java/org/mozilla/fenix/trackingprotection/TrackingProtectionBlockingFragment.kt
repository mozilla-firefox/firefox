/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.Fragment
import androidx.fragment.compose.content
import androidx.navigation.fragment.findNavController
import androidx.navigation.fragment.navArgs
import org.mozilla.fenix.e2e.SystemInsetsPaddedFragment
import org.mozilla.fenix.ext.hideToolbar
import org.mozilla.fenix.ext.requireComponents
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * A screen that displays a read-only list of the types of trackers and scripts that are being blocked by a specific
 * tracking protection mode (Standard, Strict, or Custom).
 *
 * This fragment receives the [TrackingProtectionMode] as a navigation argument and lists the tracker categories based
 * on the selected mode and its current settings. For example, in "Standard" mode, it shows a default set of blocked
 * categories, while in "Custom" mode, it reflects the user's specific choices.
 */
class TrackingProtectionBlockingFragment : Fragment(), SystemInsetsPaddedFragment {

    private val args: TrackingProtectionBlockingFragmentArgs by navArgs()

    override fun onResume() {
        super.onResume()
        hideToolbar()
        requireActivity().title = getString(args.protectionMode.titleRes)
    }

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View {
        val protectionMode = args.protectionMode
        val blockedCategories = protectionMode.blockedCategories(requireComponents.settings)

        return content {
            FirefoxTheme {
                TrackingProtectionBlockingScreen(
                    protectionMode = protectionMode,
                    blockedCategories = blockedCategories,
                    onNavigateUp = { findNavController().popBackStack() },
                )
            }
        }
    }
}
