/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.selectors

import org.mozilla.fenix.R
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.settings.advanced.LOCALE_LIST_TEST_TAG
import org.mozilla.fenix.ui.efficiency.helpers.PageReadinessProfiles
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.helpers.SelectorContainer
import org.mozilla.fenix.ui.efficiency.helpers.SelectorStrategy
import org.mozilla.fenix.ui.efficiency.helpers.SwipeDirection

object SettingsLanguageSelectors : SelectorContainer {

    val TOOLBAR_TITLE =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value = getStringResource(R.string.preferences_language),
            description = "Language toolbar title",
            readiness = PageReadinessProfiles.IDENTITY_ANCHOR,
        )

    val SEARCH_BUTTON =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_CONTENT_DESCRIPTION,
            value = getStringResource(R.string.locale_search_hint),
            description = "Language toolbar search button",
            readiness = PageReadinessProfiles.READY_CONTENT,
        )

    @Suppress("FunctionName")
    fun LANGUAGE_OPTION(language: String = "") =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT_UNDER_TAG,
            value = language,
            secondaryValue = LOCALE_LIST_TEST_TAG,
            description = "Select language '$language'",
            scrollDirection = SwipeDirection.UP,
            bidirectional = true,
        )
}
