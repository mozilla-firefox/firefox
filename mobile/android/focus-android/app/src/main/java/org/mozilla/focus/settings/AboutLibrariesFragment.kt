/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import mozilla.components.support.license.LibrariesList
import mozilla.components.support.license.LicenseData
import org.mozilla.focus.R

/** Displays the list of software licenses used within the app and it's full license content. */
class AboutLibrariesFragment : BaseComposeFragment() {
    override val titleText: String
        get() = getString(R.string.open_source_licenses_title, getString(R.string.app_name))

    @Composable
    override fun Content() {
        LibrariesList(
            licenseData =
                LicenseData(
                    licenses = R.raw.third_party_licenses,
                    metadata = R.raw.third_party_license_metadata,
                ),
            modifier = Modifier.testTag(AboutLibrariesTestTags.LIST).semantics { testTagsAsResourceId = true },
        )
    }
}

internal object AboutLibrariesTestTags {
    const val LIST = "about.libraries.list"
}
