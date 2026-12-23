/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.tests

import androidx.test.filters.SdkSuppress
import org.junit.Test
import org.mozilla.fenix.customannotations.Critical
import org.mozilla.fenix.customannotations.SmokeTest
import org.mozilla.fenix.helpers.AppAndSystemHelper.bringAppToForeground
import org.mozilla.fenix.helpers.AppAndSystemHelper.putAppToBackground
import org.mozilla.fenix.ui.efficiency.helpers.BaseTest
import org.mozilla.fenix.ui.efficiency.navigation.LaunchConfig
import org.mozilla.fenix.ui.efficiency.selectors.HomeSelectors
import org.mozilla.fenix.ui.efficiency.selectors.OnboardingSelectors

/**
 * Converted Onboarding card smoke tests (Phase A).
 *
 * Launches with onboarding enabled via BaseTest(LaunchConfig(skipOnboarding = false)). Live card order (from
 * onboarding.fml.yaml) is: Terms of Use → Default Browser.
 *
 * mozVerify requires the card to be *displayed*, so each test walks to its card. Advancing uses the standard
 * mozClick(...) on the shared "Continue"/"Not now" controls — resolve() clicks the match on the currently-visible page
 * (the cards share button text and sit in a HorizontalPager).
 */
class OnboardingTest : BaseTest(LaunchConfig(skipOnboarding = false)) {

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3960916
    @SmokeTest
    @Test
    fun verifyTheTermsOfUseOnboardingCardTest() {
        on.onboarding.navigateToPage().mozVerify(OnboardingSelectors.TERMS_OF_USE_TITLE)
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3960907
    @Critical
    @Test
    fun verifyTheSetAsDefaultBrowserOnboardingCardTest() {
        on.onboarding
            .navigateToPage()
            .mozVerify(OnboardingSelectors.TERMS_OF_USE_TITLE)
            .mozClick(OnboardingSelectors.CONTINUE_BUTTON)
            .mozVerify(OnboardingSelectors.DEFAULT_BROWSER_TITLE)

        putAppToBackground()
        bringAppToForeground()

        on.onboarding.mozVerify(OnboardingSelectors.DEFAULT_BROWSER_TITLE).mozClick(OnboardingSelectors.NOT_NOW_BUTTON)
        on.home.mozVerifyElementsByGroup(HomeSelectors.Group.TOP_SITES_COMPOSE)
    }

    // TestRail link: https://mozilla.testrail.io/index.php?/cases/view/3960912
    // Firefox is not the default browser: "Continue" raises the system set-as-default prompt (API 29+). "Set as
    // default" is inactive because Firefox is not the current default, so no new selection is made.
    @Critical
    @SdkSuppress(minSdkVersion = 29)
    @Test
    fun verifyTheSetAsDefaultBrowserSystemDialogTest() {
        on.onboarding.navigateToPage().mozVerify(OnboardingSelectors.TERMS_OF_USE_TITLE)
        on.onboarding
            .acceptTermsOfUseAndRaiseDefaultBrowserPrompt()
            .mozVerify(OnboardingSelectors.SET_AS_DEFAULT_DIALOG_TITLE)
            .mozVerify(OnboardingSelectors.SET_AS_DEFAULT_DIALOG_APP_OPTION)
            .mozVerify(OnboardingSelectors.SET_AS_DEFAULT_DIALOG_CANCEL_BUTTON)
            .mozVerify(OnboardingSelectors.SET_AS_DEFAULT_DIALOG_CONFIRM_BUTTON)
            .mozVerifyElementIsNotEnabled(OnboardingSelectors.SET_AS_DEFAULT_DIALOG_CONFIRM_BUTTON)
    }
}
