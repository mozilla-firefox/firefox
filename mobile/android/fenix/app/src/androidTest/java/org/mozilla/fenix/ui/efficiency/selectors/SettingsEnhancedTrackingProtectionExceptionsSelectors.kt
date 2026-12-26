/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.selectors

import mozilla.components.compose.base.R as composeBaseR
import org.mozilla.fenix.R
import org.mozilla.fenix.exceptions.trackingprotection.ui.TRACKING_PROTECTION_EXCEPTIONS_ITEM_TEST_TAG
import org.mozilla.fenix.exceptions.trackingprotection.ui.TRACKING_PROTECTION_EXCEPTIONS_LIST_TEST_TAG
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.ui.efficiency.helpers.PageReadinessProfiles
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.helpers.SelectorContainer
import org.mozilla.fenix.ui.efficiency.helpers.SelectorStrategy

object SettingsEnhancedTrackingProtectionExceptionsSelectors : SelectorContainer {

    val TOOLBAR_TITLE =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value = getStringResource(R.string.preference_exceptions),
            description = "Tracking Protection exceptions toolbar title",
            readiness = PageReadinessProfiles.IDENTITY_ANCHOR,
        )

    val NAVIGATE_UP_BUTTON =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_CONTENT_DESCRIPTION,
            value =
                getStringResource(composeBaseR.string.mozac_compose_base_top_app_bar_navigate_up_content_description),
            description = "Tracking Protection exceptions navigate up toolbar button",
        )

    val EMPTY_MESSAGE =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value = getStringResource(R.string.exceptions_empty_message_description),
            description = "Exceptions empty state message",
        )

    val EXCEPTIONS_LIST =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TAG,
            value = TRACKING_PROTECTION_EXCEPTIONS_LIST_TEST_TAG,
            description = "Tracking Protection exceptions list",
        )

    val LEARN_MORE_LINK =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_CONTENT_DESCRIPTION_SUBSTRING,
            value = getStringResource(R.string.exceptions_empty_message_learn_more_link),
            description = "Learn more link",
        )

    // After tapping the Exceptions "Learn more" link the SUMO article opens in the browser. The path redirects
    // (see the legacy BrowserRobot.verifyETPLearnMoreURL fallback chain), so match the stable host as a substring
    // of the toolbar's displayed URL rather than a full URL.
    val LEARN_MORE_URL =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT_CONTAINS,
            value = "support.mozilla.org",
            description = "Enhanced tracking protection SUMO article URL",
        )

    // A site row in the populated exceptions list, identified by its site URL.
    @Suppress("FunctionName")
    fun EXCEPTION_ROW(siteUrl: String) =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TAG,
            value = "$TRACKING_PROTECTION_EXCEPTIONS_ITEM_TEST_TAG.$siteUrl",
            description = "Exceptions list entry for '$siteUrl'",
        )

    // The delete button of the row for siteUrl.
    @Suppress("FunctionName")
    fun REMOVE_SITE_BUTTON(siteUrl: String) =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_CONTENT_DESCRIPTION_UNDER_TAG,
            value = getStringResource(R.string.history_delete_item),
            secondaryValue = "$TRACKING_PROTECTION_EXCEPTIONS_ITEM_TEST_TAG.$siteUrl",
            description = "Remove the site exception for '$siteUrl'",
        )
}
