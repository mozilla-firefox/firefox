/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabstray.data

import java.util.UUID
import mozilla.components.browser.state.state.TabSessionState
import mozilla.components.browser.state.state.createTab

/**
 * Creates a [TabSessionState] old enough to be considered inactive. For debug tools and tests.
 *
 * @param url The URL of the tab.
 * @param id The ID of the tab.
 * @param title The title of the tab.
 */
internal fun createInactiveTab(
    url: String,
    id: String = UUID.randomUUID().toString(),
    title: String = "",
): TabSessionState =
    createTab(
        url = url,
        id = id,
        title = title,
        createdAt = 0L,
    )
