/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.nimbus.view

import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.experiments.nimbus.Branch

@RunWith(AndroidJUnit4::class)
class NimbusBranchesTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val control = Branch(slug = "control", ratio = 1)
    private val treatment = Branch(slug = "treatment", ratio = 1)

    @Test
    fun `GIVEN a selected branch WHEN the branches are displayed THEN only the selected branch is marked as selected`() {
        composeTestRule.setContent {
            NimbusBranches(
                branches = listOf(control, treatment),
                selectedBranch = treatment.slug,
                onBranchClick = {},
            )
        }

        composeTestRule.onNodeWithText(control.slug).assertIsNotSelected()
        composeTestRule.onNodeWithText(treatment.slug).assertIsSelected()
    }

    @Test
    fun `WHEN a branch is clicked THEN the click callback is invoked with that branch`() {
        var clickedBranch: Branch? = null

        composeTestRule.setContent {
            NimbusBranches(
                branches = listOf(control, treatment),
                selectedBranch = "",
                onBranchClick = { clickedBranch = it },
            )
        }

        composeTestRule.onNodeWithText(control.slug).performClick()

        assertEquals(control, clickedBranch)
    }
}
