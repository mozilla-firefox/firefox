/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.pageObjects

import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import org.mozilla.fenix.helpers.HomeActivityIntentTestRule
import org.mozilla.fenix.ui.efficiency.helpers.BasePage
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.navigation.NavigationGraph
import org.mozilla.fenix.ui.efficiency.navigation.NavigationOptions
import org.mozilla.fenix.ui.efficiency.navigation.NavigationStep
import org.mozilla.fenix.ui.efficiency.selectors.SettingsAccessibilitySelectors

class SettingsAccessibilityPage(composeRule: AndroidComposeTestRule<HomeActivityIntentTestRule, *>) :
    BasePage(composeRule) {
    override val pageName = "SettingsAccessibilityPage"

    internal override fun registerNavigation(builder: NavigationGraph.Builder) {
        builder.register(
            from = pageName,
            to = "SettingsPage",
            steps = listOf(NavigationStep.Click(SettingsAccessibilitySelectors.GO_BACK_BUTTON)),
        )
    }

    override val selectorCatalog = SettingsAccessibilitySelectors

    override fun navigateToPage(
        url: String,
        forceNavigation: Boolean,
        navigationOptions: NavigationOptions,
    ): SettingsAccessibilityPage {
        super.navigateToPage(url, forceNavigation, navigationOptions)
        return this
    }

    /**
     * Assert the full font-sizing section against a given state: titles/summaries present, both switch toggles in the
     * expected checked state, the slider present at 100% and enabled or not. Each toggle is a SwitchListItem, which
     * exposes its state as `selected` on the merged row rather than as a ToggleableState.
     */
    fun verifyFontSizingMenuItems(
        isTheAutomaticFontSizingToggleChecked: Boolean,
        isTheFontSizingSliderEnabled: Boolean,
        isTheZoomOnAllWebsitesToggleChecked: Boolean,
    ): SettingsAccessibilityPage {
        mozVerify(SettingsAccessibilitySelectors.AUTOMATIC_FONT_SIZING_TITLE)
        mozVerify(SettingsAccessibilitySelectors.AUTOMATIC_FONT_SIZING_SUMMARY)
        verifyToggleChecked(
            SettingsAccessibilitySelectors.AUTOMATIC_FONT_SIZING_TITLE,
            isTheAutomaticFontSizingToggleChecked,
        )

        mozVerify(SettingsAccessibilitySelectors.FONT_SIZE_TITLE)
        mozVerify(SettingsAccessibilitySelectors.FONT_SIZE_SUBTITLE)
        mozVerify(SettingsAccessibilitySelectors.FONT_SIZE_SLIDER)
        mozVerifyAnyContainsText(SettingsAccessibilitySelectors.FONT_SIZE_SLIDER_VALUE, "100 %")
        if (isTheFontSizingSliderEnabled) {
            mozVerifyElementIsEnabled(SettingsAccessibilitySelectors.FONT_SIZE_SLIDER)
        } else {
            mozVerifyElementIsNotEnabled(SettingsAccessibilitySelectors.FONT_SIZE_SLIDER)
        }

        mozVerify(SettingsAccessibilitySelectors.ZOOM_ON_ALL_WEBSITES_TITLE)
        mozVerify(SettingsAccessibilitySelectors.ZOOM_ON_ALL_WEBSITES_SUMMARY)
        verifyToggleChecked(
            SettingsAccessibilitySelectors.ZOOM_ON_ALL_WEBSITES_TITLE,
            isTheZoomOnAllWebsitesToggleChecked,
        )
        return this
    }

    fun clickAutomaticFontSizingToggle(): SettingsAccessibilityPage {
        mozClick(SettingsAccessibilitySelectors.AUTOMATIC_FONT_SIZING_TITLE)
        return this
    }

    fun changeTextSizeSlider(seekBarPercentage: Int): SettingsAccessibilityPage {
        mozSetSliderValue(SettingsAccessibilitySelectors.FONT_SIZE_SLIDER, seekBarPercentage.toFloat())
        return this
    }

    fun verifyTextSizePercentage(textSize: Int): SettingsAccessibilityPage {
        mozVerifyAnyContainsText(SettingsAccessibilitySelectors.FONT_SIZE_SLIDER_VALUE, "$textSize %")
        return this
    }

    private fun verifyToggleChecked(toggleSelector: Selector, isChecked: Boolean) {
        if (isChecked) {
            mozVerifyElementIsSelected(toggleSelector)
        } else {
            mozVerifyElementIsNotSelected(toggleSelector)
        }
    }
}
