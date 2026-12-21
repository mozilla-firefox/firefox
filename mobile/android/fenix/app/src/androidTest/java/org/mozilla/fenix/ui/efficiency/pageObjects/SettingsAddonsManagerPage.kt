/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.pageObjects

import android.widget.RelativeLayout
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.ViewMatchers.hasDescendant
import androidx.test.espresso.matcher.ViewMatchers.isAssignableFrom
import androidx.test.espresso.matcher.ViewMatchers.isDisplayed
import androidx.test.espresso.matcher.ViewMatchers.withId
import androidx.test.espresso.matcher.ViewMatchers.withText
import mozilla.components.feature.addons.R as addonsR
import org.hamcrest.CoreMatchers.allOf
import org.mozilla.fenix.helpers.HomeActivityIntentTestRule
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTimeLong
import org.mozilla.fenix.ui.efficiency.core.reportAround
import org.mozilla.fenix.ui.efficiency.helpers.BasePage
import org.mozilla.fenix.ui.efficiency.navigation.NavigationFacts
import org.mozilla.fenix.ui.efficiency.navigation.NavigationGraph
import org.mozilla.fenix.ui.efficiency.navigation.NavigationOptions
import org.mozilla.fenix.ui.efficiency.navigation.NavigationStep
import org.mozilla.fenix.ui.efficiency.selectors.BrowserPageSelectors
import org.mozilla.fenix.ui.efficiency.selectors.HomeSelectors
import org.mozilla.fenix.ui.efficiency.selectors.MainMenuSelectors
import org.mozilla.fenix.ui.efficiency.selectors.SettingsAddonsManagerSelectors

class SettingsAddonsManagerPage(composeRule: AndroidComposeTestRule<HomeActivityIntentTestRule, *>) :
    BasePage(composeRule) {
    override val pageName = "SettingsAddonsManagerPage"

    internal override fun registerNavigation(builder: NavigationGraph.Builder) {
        builder.register(
            from = "HomePage",
            to = pageName,
            steps =
                listOf(
                    NavigationStep.Click(HomeSelectors.MAIN_MENU_BUTTON),
                    NavigationStep.Click(MainMenuSelectors.EXTENSIONS_BUTTON),
                ),
        )

        builder.register(
            from = "MainMenuPage",
            to = pageName,
            steps =
                listOf(
                    NavigationStep.Click(MainMenuSelectors.EXTENSIONS_BUTTON),
                    NavigationStep.Click(MainMenuSelectors.MANAGE_EXTENSIONS_BUTTON),
                ),
        )

        builder.register(
            from = pageName,
            to = "HomePage",
            steps = listOf(NavigationStep.Click(SettingsAddonsManagerSelectors.NAVIGATE_BACK_TOOLBAR_BUTTON)),
            requires = setOf(NavigationFacts.RETURN_SURFACE_HOME),
        )

        builder.register(
            from = pageName,
            to = "BrowserPage",
            steps = listOf(NavigationStep.Click(SettingsAddonsManagerSelectors.NAVIGATE_BACK_TOOLBAR_BUTTON)),
            requires = setOf(NavigationFacts.RETURN_SURFACE_BROWSER),
        )
    }

    override fun navigateToPage(
        url: String,
        forceNavigation: Boolean,
        navigationOptions: NavigationOptions,
    ): SettingsAddonsManagerPage {
        super.navigateToPage(url, forceNavigation, navigationOptions)
        return this
    }

    override val selectorCatalog = SettingsAddonsManagerSelectors

    /**
     * Installs [addonTitle] from the add-ons manager list, then closes the install-completed prompt. When
     * [allowInPrivateBrowsing] is true the "Allow in private browsing" checkbox is ticked before confirming. Assumes
     * the add-ons manager list is already open. Mirrors the legacy installAddon / installAddonInPrivateMode +
     * closeAddonInstallCompletePrompt flow.
     */
    fun installAddon(addonTitle: String, allowInPrivateBrowsing: Boolean = false): SettingsAddonsManagerPage {
        mozWaitUntilAbsent(SettingsAddonsManagerSelectors.ADD_ONS_PROGRESS_BAR, timeout = waitingTimeLong)
        mozClick(SettingsAddonsManagerSelectors.INSTALL_ADDON_BUTTON(addonTitle))
        mozVerify(SettingsAddonsManagerSelectors.ADDON_PERMISSION_PROMPT_TITLE(addonTitle), timeout = waitingTimeLong)
        if (allowInPrivateBrowsing) {
            mozClick(SettingsAddonsManagerSelectors.ALLOW_IN_PRIVATE_BROWSING_CHECKBOX)
        }
        // The permission dialog disables its Add button for ~1s after appearing, so wait for it to
        // become enabled before clicking (mirrors the legacy allowPermissionToInstall).
        mozClickWhenEnabled(SettingsAddonsManagerSelectors.ADDON_PERMISSION_ALLOW_BUTTON)
        mozVerify(SettingsAddonsManagerSelectors.ADDON_INSTALL_COMPLETED_TITLE(addonTitle), timeout = waitingTimeLong)
        // Closing the "<addon> was added" dialog is best-effort: some extensions auto-open an
        // onboarding tab on install that tears the dialog down first, and the legacy
        // closeAddonInstallCompletePrompt ignored the click result too.
        mozClickIfPresent(SettingsAddonsManagerSelectors.ADDON_INSTALL_COMPLETED_OK_BUTTON)
        return this
    }

    /**
     * Verifies the complete recommended-list row for [addonName]: brings it into view, then asserts that one
     * `add_on_item` row carries its icon and install button, and - within that same row's `details_container` - its
     * name, [expectedDescription], rating and review count. Scoping every check to a single row is what keeps another
     * visible extension from satisfying the selectors if this one loses a field, which the per-selector list checks
     * cannot catch. Mirrors the legacy verifyAddonsItems() Espresso matcher.
     */
    fun verifyRecommendedAddonRow(addonName: String, expectedDescription: String): SettingsAddonsManagerPage {
        mozVerify(SettingsAddonsManagerSelectors.ADDON_NAME(addonName), applyPreconditions = true)
        return reportAround(
            "verify_recommended_addon_row",
            "Verifying the complete '$addonName' recommended add-on row",
            dumpOnFailure = true,
        ) {
            onView(
                    allOf(
                        isAssignableFrom(RelativeLayout::class.java),
                        withId(addonsR.id.add_on_item),
                        hasDescendant(withId(addonsR.id.add_on_icon)),
                        hasDescendant(
                            allOf(
                                withId(addonsR.id.details_container),
                                hasDescendant(withText(addonName)),
                                hasDescendant(withText(expectedDescription)),
                                hasDescendant(withId(addonsR.id.rating)),
                                hasDescendant(withId(addonsR.id.review_count)),
                            )
                        ),
                        hasDescendant(withId(addonsR.id.add_button)),
                    )
                )
                // The allOf matcher proves one row carries every field; this only confirms it is on screen. No
                // 100%-visibility check here or on the icon: the precondition swipe stops once the name is
                // reachable, leaving the row's top clipped by the "Recommended" header, which flaked both.
                .check(matches(isDisplayed()))
        }
    }

    /**
     * Opens the detail screen for the installed [addonTitle] and removes it, returning to the add-ons manager list.
     * Mirrors the legacy openDetailedMenuForAddon + removeAddon flow.
     */
    fun removeInstalledExtension(addonTitle: String): SettingsAddonsManagerPage {
        mozVerify(SettingsAddonsManagerSelectors.INSTALLED_ADDON_ITEM(addonTitle))
        mozClick(SettingsAddonsManagerSelectors.INSTALLED_ADDON_ITEM(addonTitle))
        mozVerify(SettingsAddonsManagerSelectors.REMOVE_ADDON_BUTTON)
        mozClick(SettingsAddonsManagerSelectors.REMOVE_ADDON_BUTTON)
        mozVerify(SettingsAddonsManagerSelectors.REMOVE_ADDON_DIALOG_CONFIRM_BUTTON)
        mozClick(SettingsAddonsManagerSelectors.REMOVE_ADDON_DIALOG_CONFIRM_BUTTON)
        return this
    }

    /**
     * Opens the detail screen for the installed [addonTitle] and drives its enable/disable toggle to [enabled], then
     * returns to the add-ons manager list. Reads the switch first and taps only when it is not already in the requested
     * state - a blind toggle would flip the wrong way if the starting state changed (e.g. across a restart) - then
     * verifies the switch ends up in [enabled] before going back. Enabling and disabling drive the same
     * `enable_switch`, so one helper covers both. Mirrors the legacy openDetailedMenuForAddon +
     * enableExtension/disableExtension + waitUntilSnackbarGone + goBack flow.
     */
    fun toggleInstalledExtension(addonTitle: String, enabled: Boolean): SettingsAddonsManagerPage {
        mozVerify(SettingsAddonsManagerSelectors.INSTALLED_ADDON_ITEM(addonTitle), applyPreconditions = true)
        mozClick(SettingsAddonsManagerSelectors.INSTALLED_ADDON_ITEM(addonTitle))
        mozVerify(SettingsAddonsManagerSelectors.ENABLE_OR_DISABLE_EXTENSION_TOGGLE)
        if (mozIsElementChecked(SettingsAddonsManagerSelectors.ENABLE_OR_DISABLE_EXTENSION_TOGGLE) != enabled) {
            mozClick(SettingsAddonsManagerSelectors.ENABLE_OR_DISABLE_EXTENSION_TOGGLE)
            // The enabled/disabled snackbar overlays the toolbar; wait it out before navigating back,
            // mirroring the legacy waitUntilSnackbarGone.
            mozWaitUntilAbsent(BrowserPageSelectors.SNACKBAR)
        }
        if (enabled) {
            mozVerifyElementIsChecked(SettingsAddonsManagerSelectors.ENABLE_OR_DISABLE_EXTENSION_TOGGLE)
        } else {
            mozVerifyElementIsNotChecked(SettingsAddonsManagerSelectors.ENABLE_OR_DISABLE_EXTENSION_TOGGLE)
        }
        mozClick(SettingsAddonsManagerSelectors.NAVIGATE_BACK_TOOLBAR_BUTTON)
        return this
    }
}
