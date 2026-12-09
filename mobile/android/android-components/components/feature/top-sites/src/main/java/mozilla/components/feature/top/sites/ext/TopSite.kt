/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.top.sites.ext

import mozilla.components.feature.top.sites.TopSite
import mozilla.components.support.ktx.kotlin.getRepresentativeSnippet
import mozilla.components.support.ktx.util.UrlStringUtils

/**
 * Returns true if the given url is in the list top site and false otherwise.
 *
 * @param url The URL string.
 */
fun List<TopSite>.hasUrl(url: String): Boolean {
    for (topSite in this) {
        // Strip the https/http and WWW prefixes from the urls.
        if (UrlStringUtils.toDisplayUrl(topSite.url) == UrlStringUtils.toDisplayUrl(url)) {
            return true
        }
    }

    return false
}

/**
 * Returns true if the given url host/domain is in the list top site and false otherwise.
 *
 * @param url The URL string.
 */
fun List<TopSite>.hasHost(url: String): Boolean {
    return this.any { it.url.getRepresentativeSnippet().equals(url.getRepresentativeSnippet(), true) }
}
