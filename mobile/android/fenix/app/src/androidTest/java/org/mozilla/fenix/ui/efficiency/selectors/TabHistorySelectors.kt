/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.selectors

import org.mozilla.fenix.tabhistory.ui.TAB_HISTORY_ITEM_TEST_TAG
import org.mozilla.fenix.tabhistory.ui.TAB_HISTORY_LIST_TEST_TAG
import org.mozilla.fenix.ui.efficiency.helpers.PageReadinessProfiles
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.helpers.SelectorContainer
import org.mozilla.fenix.ui.efficiency.helpers.SelectorGroup
import org.mozilla.fenix.ui.efficiency.helpers.SelectorStrategy

object TabHistorySelectors : SelectorContainer {
    enum class Group : SelectorGroup {
        TAB_HISTORY_ITEMS
    }

    val TAB_HISTORY_LIST =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TAG,
            value = TAB_HISTORY_LIST_TEST_TAG,
            description = "Tab history list",
            readiness = PageReadinessProfiles.IDENTITY_ANCHOR,
        )

    fun TAB_HISTORY_ITEM(url: String = "") =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TAG,
            value = "$TAB_HISTORY_ITEM_TEST_TAG.$url",
            description = "Tab history item with URL: $url",
            groups = setOf(Group.TAB_HISTORY_ITEMS),
        )
}
