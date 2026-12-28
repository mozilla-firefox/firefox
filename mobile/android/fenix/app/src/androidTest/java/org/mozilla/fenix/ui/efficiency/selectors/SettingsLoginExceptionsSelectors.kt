/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.selectors

import mozilla.components.compose.base.R as composeBaseR
import org.mozilla.fenix.R
import org.mozilla.fenix.exceptions.login.ui.LOGIN_EXCEPTIONS_ITEM_TEST_TAG
import org.mozilla.fenix.exceptions.login.ui.LOGIN_EXCEPTIONS_LIST_TEST_TAG
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.ui.efficiency.helpers.PageReadinessProfiles
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.helpers.SelectorContainer
import org.mozilla.fenix.ui.efficiency.helpers.SelectorGroup
import org.mozilla.fenix.ui.efficiency.helpers.SelectorStrategy

object SettingsLoginExceptionsSelectors : SelectorContainer {
    enum class Group : SelectorGroup {
        EMPTY_LOGIN_EXCEPTIONS_LIST
    }

    val TOOLBAR_TITLE =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value = getStringResource(R.string.preference_exceptions),
            description = "Login exceptions toolbar title",
            readiness = PageReadinessProfiles.IDENTITY_ANCHOR,
        )

    val NAVIGATE_UP_BUTTON =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_CONTENT_DESCRIPTION,
            value =
                getStringResource(composeBaseR.string.mozac_compose_base_top_app_bar_navigate_up_content_description),
            description = "Login exceptions navigate up toolbar button",
        )

    val EMPTY_LOGIN_EXCEPTIONS_LIST =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value = getStringResource(R.string.preferences_passwords_exceptions_description_empty_2),
            description = "Empty login exceptions list",
            groups = setOf(Group.EMPTY_LOGIN_EXCEPTIONS_LIST),
        )

    val LOGIN_EXCEPTIONS_LIST =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TAG,
            value = LOGIN_EXCEPTIONS_LIST_TEST_TAG,
            description = "Login exceptions list",
        )

    @Suppress("FunctionName")
    fun EXCEPTION_ROW(origin: String = "") =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TAG,
            value = "$LOGIN_EXCEPTIONS_ITEM_TEST_TAG.$origin",
            description = "the login exception row for '$origin'",
        )
}
