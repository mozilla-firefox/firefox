/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabgroups.flow

import kotlin.test.Test
import kotlin.test.assertEquals
import org.mozilla.fenix.components.metrics.MetricsUtils.TabGroupAccessPoint

class TabGroupFlowEntryPointTest {
    @Test
    fun `WHEN the flow is opened from the browser menu THEN the access point is the browser menu`() {
        assertEquals(TabGroupAccessPoint.BROWSER_MENU, TabGroupFlowEntryPoint.AddTabToGroup(tabId = "1").accessPoint)
        assertEquals(TabGroupAccessPoint.BROWSER_MENU, TabGroupFlowEntryPoint.MoveTabToGroup(tabId = "1").accessPoint)
    }

    @Test
    fun `WHEN a group is viewed THEN the access point is the one it was opened from`() {
        assertEquals(
            TabGroupAccessPoint.GROUP_STRIP,
            TabGroupFlowEntryPoint.ViewGroup(groupId = "1", accessPoint = TabGroupAccessPoint.GROUP_STRIP).accessPoint,
        )
    }
}
