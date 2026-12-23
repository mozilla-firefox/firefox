/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.selectors

import org.mozilla.fenix.R
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.helpers.TestHelper.appName
import org.mozilla.fenix.ui.efficiency.helpers.PageReadinessProfiles
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.helpers.SelectorContainer
import org.mozilla.fenix.ui.efficiency.helpers.SelectorGroup
import org.mozilla.fenix.ui.efficiency.helpers.SelectorStrategy

/**
 * Selectors for the first-run Onboarding flow (Compose cards shown when the app launches with onboarding enabled —
 * BaseTest(LaunchConfig(skipOnboarding = false))).
 *
 * Verified against onboarding.fml.yaml + on-device dumps. The live card order (by `ordering`) is: Terms of Use →
 * Default Browser.
 *
 * Titles are unique text, matched by COMPOSE_BY_TEXT (the title nodes expose no testTag/id). NOTE the resource names
 * are misleading: `set_to_default_title_2` renders as "Open all your links with built-in privacy" (the default-browser
 * card's title); "Set as default browser" is that card's *button*.
 *
 * The advance buttons ("Continue" / "Not now") share text across cards, and the cards sit in a HorizontalPager (all
 * composed at once), so a text match resolves the currently-displayed card's control. The tests advance via the
 * standard BasePage.mozClick(...), which clicks that match.
 */
object OnboardingSelectors : SelectorContainer {
    enum class Group : SelectorGroup {
        TERMS_OF_USE_CARD,
        DEFAULT_BROWSER_CARD,
        CONTINUE_BUTTON,
        NOT_NOW_BUTTON,
        SET_AS_DEFAULT_SYSTEM_DIALOG,
    }

    // --- Card titles (unique text; verified visible only when on that page) ---
    val TERMS_OF_USE_TITLE =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value = getStringResource(R.string.onboarding_welcome_to_firefox), // "Welcome to Firefox"
            description = "Terms of Use onboarding card title",
            groups = setOf(Group.TERMS_OF_USE_CARD),
            readiness = PageReadinessProfiles.IDENTITY_ANCHOR,
        )

    val DEFAULT_BROWSER_TITLE =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value =
                getStringResource(
                    R.string.nova_onboarding_set_to_default_title_2
                ), // "Open all your links with built-in privacy"
            description = "Default browser onboarding card title",
            groups = setOf(Group.DEFAULT_BROWSER_CARD),
        )

    // --- Advance controls (shared text across cards; click via mozClickDisplayed) ---
    val CONTINUE_BUTTON =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value = getStringResource(R.string.nova_onboarding_continue_button), // "Continue"
            description = "Onboarding Continue button (current card)",
            groups = setOf(Group.CONTINUE_BUTTON),
        )

    val NOT_NOW_BUTTON =
        Selector(
            strategy = SelectorStrategy.COMPOSE_BY_TEXT,
            value = getStringResource(R.string.nova_onboarding_negative_button), // "Not now"
            description = "Onboarding 'Not now' skip button (current card)",
            groups = setOf(Group.NOT_NOW_BUTTON),
        )

    // --- Android system "Set as default browser" prompt (OS window, not Compose; matched via UIAutomator) ---
    // Title substring is channel-independent (full title is "Set <app name> as your default browser app?").
    val SET_AS_DEFAULT_DIALOG_TITLE =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT_CONTAINS,
            value = "as your default browser app?",
            description = "System set-as-default-browser dialog title",
            groups = setOf(Group.SET_AS_DEFAULT_SYSTEM_DIALOG),
        )

    // Exact appName: it equals the browser-list row's label (both are android:label) and targets that row, whereas a
    // substring match would also hit the title ("Set <appName> as your default browser app?") and verify nothing new.
    val SET_AS_DEFAULT_DIALOG_APP_OPTION =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR2_BY_TEXT,
            value = appName,
            description = "App entry in the system set-as-default-browser dialog browser list",
            groups = setOf(Group.SET_AS_DEFAULT_SYSTEM_DIALOG),
        )

    val SET_AS_DEFAULT_DIALOG_CANCEL_BUTTON =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT,
            value = "Cancel",
            description = "System set-as-default-browser dialog Cancel button",
            groups = setOf(Group.SET_AS_DEFAULT_SYSTEM_DIALOG),
        )

    // Exact text so it does not match the card's "Set as default browser" button behind the dialog.
    val SET_AS_DEFAULT_DIALOG_CONFIRM_BUTTON =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT,
            value = "Set as default",
            description = "System set-as-default-browser dialog 'Set as default' button",
            groups = setOf(Group.SET_AS_DEFAULT_SYSTEM_DIALOG),
        )
}
