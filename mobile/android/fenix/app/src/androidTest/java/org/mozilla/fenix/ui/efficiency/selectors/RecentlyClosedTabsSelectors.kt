/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.selectors

import org.mozilla.fenix.R
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.library.recentlyclosed.ui.RECENTLY_CLOSED_ITEM_TEST_TAG
import org.mozilla.fenix.ui.efficiency.helpers.PageReadinessProfiles
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.helpers.SelectorContainer
import org.mozilla.fenix.ui.efficiency.helpers.SelectorGroup
import org.mozilla.fenix.ui.efficiency.helpers.SelectorStrategy

object RecentlyClosedTabsSelectors : SelectorContainer {
    enum class Group : SelectorGroup {
        EMPTY_RECENTLY_CLOSED_TABS_LIST
    }

    // Toolbar title is present whether the list is empty or populated, so it (not the empty-state view)
    // is the reliable page-arrival signal for navigateToPage().
    val MENU_TITLE =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value = getStringResource(R.string.library_recently_closed_tabs),
            description = "Recently closed tabs toolbar title",
            readiness = PageReadinessProfiles.IDENTITY_ANCHOR,
        )

    // Only present when there are no recently-closed tabs. Kept out of readiness so the page
    // is reachable/assertable in the populated state too.
    val EMPTY_RECENTLY_CLOSED_TABS_LIST =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value = getStringResource(R.string.recently_closed_empty_message),
            description = "Empty recently closed tabs view",
            groups = setOf(Group.EMPTY_RECENTLY_CLOSED_TABS_LIST),
        )

    @Suppress("FunctionName")
    fun RECENTLY_CLOSED_ITEM(title: String) =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value = title,
            description = "Recently closed tab item with title: $title",
        )

    @Suppress("FunctionName")
    fun RECENTLY_CLOSED_ITEM_URL(url: String) =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TAG,
            value = "$RECENTLY_CLOSED_ITEM_TEST_TAG.$url",
            description = "Recently closed tab item with url: $url",
        )

    @Suppress("FunctionName")
    fun ITEM_DELETE_BUTTON(url: String) =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_CONTENT_DESCRIPTION_UNDER_TAG,
            value = getStringResource(R.string.history_delete_item),
            secondaryValue = "$RECENTLY_CLOSED_ITEM_TEST_TAG.$url",
            description = "Recently closed tab item delete button for '$url'",
        )

    val SHOW_FULL_HISTORY_BUTTON =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value = getStringResource(R.string.recently_closed_show_full_history),
            description = "Recently closed tab item show full history button",
        )

    val NAVIGATE_UP_BUTTON =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_CONTENT_DESCRIPTION,
            value = getStringResource(R.string.action_bar_up_description),
            description = "Recently closed tabs navigate up toolbar button",
        )
}
