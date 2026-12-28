/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.support.license

import androidx.annotation.RawRes

/**
 * The resource location for the license information, generated using the OSS license plugin.
 *
 * @property licenses the license data.
 * @property metadata the information needed to parse the [licenses] file.
 */
data class LicenseData(
    @param:RawRes val licenses: Int,
    @param:RawRes val metadata: Int,
)
