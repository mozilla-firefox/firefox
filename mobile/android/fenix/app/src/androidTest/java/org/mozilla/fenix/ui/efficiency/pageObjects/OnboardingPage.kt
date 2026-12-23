/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.pageObjects

import android.os.SystemClock
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.compose.ui.test.onRoot
import androidx.test.uiautomator.By
import org.mozilla.fenix.helpers.HomeActivityIntentTestRule
import org.mozilla.fenix.helpers.TestAssetHelper
import org.mozilla.fenix.helpers.TestHelper.mDevice
import org.mozilla.fenix.ui.efficiency.helpers.BasePage
import org.mozilla.fenix.ui.efficiency.navigation.LaunchConfig
import org.mozilla.fenix.ui.efficiency.navigation.NavigationArrival
import org.mozilla.fenix.ui.efficiency.navigation.NavigationGraph
import org.mozilla.fenix.ui.efficiency.selectors.OnboardingSelectors

/**
 * The first-run Onboarding flow.
 *
 * Only reachable when the app launches with onboarding enabled — declare the test class as
 * `BaseTest(LaunchConfig(skipOnboarding = false))`. The AppEntry -> OnboardingPage edge has no steps because the flow
 * is already on screen at launch; navigateToPage() confirms arrival via its readiness selectors (the Terms of Use card
 * title).
 */
class OnboardingPage(composeRule: AndroidComposeTestRule<HomeActivityIntentTestRule, *>) : BasePage(composeRule) {

    override val pageName = "OnboardingPage"

    internal override fun registerNavigation(builder: NavigationGraph.Builder) {
        builder.register(
            from = "AppEntry",
            to = pageName,
            steps = listOf(),
            arrival = NavigationArrival.LAUNCH_REACHED,
            launch = LaunchConfig(skipOnboarding = false),
        )
    }

    override val selectorCatalog = OnboardingSelectors

    /**
     * Accept the Terms of Use ("Continue"), advancing the pager to the default-browser card, which raises the system
     * "Set as default browser" prompt. The pager advance only progresses while the Compose clock is pumped by a
     * semantics fetch (not waitForIdle/sleep/UIAutomator), so pump it here with a direct composeRule fetch — never a
     * moz* verb, which OverlayRegistry would use to auto-cancel the prompt — until the prompt window is up.
     */
    fun acceptTermsOfUseAndRaiseDefaultBrowserPrompt(): OnboardingPage {
        mozClick(OnboardingSelectors.CONTINUE_BUTTON)
        val promptTitle = By.textContains(OnboardingSelectors.SET_AS_DEFAULT_DIALOG_TITLE.value)
        val deadline = SystemClock.uptimeMillis() + TestAssetHelper.waitingTime
        while (!mDevice.hasObject(promptTitle) && SystemClock.uptimeMillis() < deadline) {
            try {
                composeRule.onRoot().fetchSemanticsNode()
            } catch (ignored: AssertionError) {
                // A transient second Compose root (a popup/second ComposeView mid-advance) makes onRoot() match >1.
            } catch (ignored: IllegalStateException) {
                // The prompt pauses the activity and the Compose tree disappears; the loop then exits on hasObject().
            }
        }
        return this
    }
}
