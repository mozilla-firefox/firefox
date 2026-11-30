/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.pageObjects

import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import org.mozilla.fenix.helpers.HomeActivityIntentTestRule
import org.mozilla.fenix.ui.efficiency.core.ElementResolution
import org.mozilla.fenix.ui.efficiency.core.ElementState
import org.mozilla.fenix.ui.efficiency.helpers.BasePage
import org.mozilla.fenix.ui.efficiency.navigation.NavigationGraph
import org.mozilla.fenix.ui.efficiency.navigation.NavigationOptions
import org.mozilla.fenix.ui.efficiency.navigation.NavigationStep
import org.mozilla.fenix.ui.efficiency.selectors.SettingsSearchManageShortcutsSelectors
import org.mozilla.fenix.ui.efficiency.selectors.SettingsSearchSelectors
import org.mozilla.fenix.ui.efficiency.selectors.SettingsSelectors

class SettingsSearchManageShortcutsPage(composeRule: AndroidComposeTestRule<HomeActivityIntentTestRule, *>) :
    BasePage(composeRule) {
    override val pageName = "SettingsSearchManageShortcutsPage"

    internal override fun registerNavigation(builder: NavigationGraph.Builder) {
        builder.register(
            from = "SettingsSearchPage",
            to = pageName,
            steps = listOf(NavigationStep.Click(SettingsSearchSelectors.MANAGE_SHORTCUTS_SETTING_OPTION)),
        )

        builder.register(
            from = pageName,
            to = "SettingsSearchPage",
            steps = listOf(NavigationStep.Click(SettingsSelectors.GO_BACK_BUTTON)),
        )
    }

    override val selectorCatalog = SettingsSearchManageShortcutsSelectors

    // Covariant override so the page's own helpers (selectSearchShortcut) can be chained directly off
    // navigateToPage() - BasePage.navigateToPage returns BasePage, which would hide them.
    override fun navigateToPage(
        url: String,
        forceNavigation: Boolean,
        navigationOptions: NavigationOptions,
    ): SettingsSearchManageShortcutsPage {
        super.navigateToPage(url, forceNavigation = forceNavigation, navigationOptions = navigationOptions)
        return this
    }

    /**
     * Ensures [engineName]'s shortcut checkbox is checked, clicking it only when it is unchecked so the result does not
     * depend on the channel's default engine set.
     */
    fun selectSearchShortcut(engineName: String): SettingsSearchManageShortcutsPage {
        val checkbox = SettingsSearchManageShortcutsSelectors.SEARCH_ENGINE_SHORTCUT_CHECKBOX(engineName)
        mozVerify(checkbox)
        val element = (locate(checkbox, applyPreconditions = true) as? ElementResolution.Found)?.element
        if (element == null || !ElementState.probe(element, ElementState.Trait.CHECKED)) {
            mozClick(checkbox)
        }
        mozVerifyElementIsChecked(checkbox)
        return this
    }
}
