/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.selectors

import org.mozilla.fenix.R
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.helpers.TestHelper.appName
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.helpers.SelectorContainer
import org.mozilla.fenix.ui.efficiency.helpers.SelectorStrategy

object LauncherSelectors : SelectorContainer {

    // The branded app label (channel-specific), located in the app drawer rather than the home screen.
    val FIREFOX_APP_ICON =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR2_BY_TEXT,
            value = appName,
            description = "Firefox app icon on the device launcher",
        )

    val NEW_TAB_SHORTCUT =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT,
            value = getStringResource(R.string.home_screen_shortcut_open_new_tab_2),
            description = "New tab app shortcut in the launcher popup",
        )

    // Pinned search widget, matched on the widget root's content description "Open a new <app> tab"
    // (search_widget_content_description_2) — NOT widget_picket_description, which is only the picker label.
    val SEARCH_WIDGET =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR2_BY_DESCRIPTION_CONTAINS,
            value = getStringResource(R.string.search_widget_content_description_2, appName),
            description = "Firefox search widget on the device home screen",
        )

    // System "pin widget" confirm button (Android S+); pre-S launchers use the "Add automatically" fallback below.
    val SYSTEM_PROMPT_ADD_WIDGET_BUTTON =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR2_BY_TEXT_CONTAINS,
            value = "Add to home screen",
            description = "System add-widget-to-home-screen confirmation button",
        )

    val SYSTEM_PROMPT_ADD_WIDGET_BUTTON_LEGACY =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR2_BY_TEXT_CONTAINS,
            value = "Add automatically",
            description = "System add-widget-to-home-screen confirmation button (pre-S launchers)",
        )

    val SYSTEM_PROMPT_CANCEL_BUTTON =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR2_BY_TEXT,
            value = "Cancel",
            description = "System add-widget-to-home-screen prompt cancel button",
        )
}
