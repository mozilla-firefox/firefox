/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.robots

import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.waitUntilAtLeastOneExists
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.matcher.ViewMatchers.withContentDescription
import androidx.test.uiautomator.UiSelector
import org.mozilla.fenix.R
import org.mozilla.fenix.helpers.DataGenerationHelper.getStringResource
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTime
import org.mozilla.fenix.helpers.click
import org.mozilla.fenix.nimbus.view.NIMBUS_BRANCH_ITEM_TEST_TAG

/** Implementation of Robot Pattern for the experiments sub menu. */
class SettingsSubMenuExperimentsRobot(private val composeTestRule: ComposeTestRule) {

    class Transition {

        fun goBackToHomeScreen(
            composeTestRule: ComposeTestRule,
            interact: HomeScreenRobot.() -> Unit,
        ): HomeScreenRobot.Transition {
            goBackButton().click()

            HomeScreenRobot(composeTestRule).interact()
            return HomeScreenRobot.Transition(composeTestRule)
        }

        fun goBack(interact: SettingsRobot.() -> Unit): SettingsRobot.Transition {
            goBackButton().click()

            SettingsRobot().interact()
            return SettingsRobot.Transition()
        }
    }

    private fun getExperiment(experimentName: String): UiSelector? {
        return UiSelector().textContains(experimentName)
    }

    fun verifyExperimentExists(title: String) {
        val experiment = getExperiment(title)

        checkNotNull(experiment)
    }

    fun verifyExperimentEnrolled(title: String) {
        openExperimentBranches(title)
        selectedBranch().assertExists()
        branchesBackButton().performClick()
    }

    fun verifyExperimentNotEnrolled(title: String) {
        openExperimentBranches(title)
        selectedBranch().assertDoesNotExist()
        branchesBackButton().performClick()
    }

    fun unenrollfromExperiment(title: String) {
        openExperimentBranches(title)
        selectedBranch().performClick()
        selectedBranch().assertDoesNotExist()
        branchesBackButton().performClick()
    }

    private fun openExperimentBranches(title: String) {
        composeTestRule.waitUntilAtLeastOneExists(hasText(title, substring = true), waitingTime)
        composeTestRule.onNodeWithText(title, substring = true).performClick()
        composeTestRule.waitUntilAtLeastOneExists(hasTestTag(NIMBUS_BRANCH_ITEM_TEST_TAG), waitingTime)
    }

    private fun selectedBranch() = composeTestRule.onNode(isSelected())

    private fun branchesBackButton() =
        composeTestRule.onNodeWithContentDescription(getStringResource(R.string.action_bar_up_description))
}

private fun goBackButton() = onView(withContentDescription(R.string.action_bar_up_description))
