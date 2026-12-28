/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.support.license

import androidx.activity.ComponentDialog
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.text.LinkAnnotation
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.shadows.ShadowDialog

@RunWith(AndroidJUnit4::class)
class LibrariesListTest {
    @get:Rule val composeTestRule = createComposeRule()

    private val libraries =
        listOf(
            LibraryItem(name = "libA", license = "License of A"),
            LibraryItem(name = "libB", license = "License of B"),
        )

    @Test
    fun `WHEN a library is clicked THEN only its license is shown`() {
        composeTestRule.setContent { LibrariesList(libraries = libraries) }
        composeTestRule.onNodeWithText("libA").assertIsDisplayed()
        composeTestRule.onNodeWithText("License of B").assertDoesNotExist()

        composeTestRule.onNodeWithText("libB").performClick()

        composeTestRule.onNodeWithText("License of B").assertIsDisplayed()
        composeTestRule.onNodeWithText("License of A").assertDoesNotExist()
    }

    @Test
    fun `GIVEN a license is shown WHEN navigating back THEN the license is dismissed`() {
        composeTestRule.setContent { LibrariesList(libraries = libraries) }
        composeTestRule.onNodeWithText("libA").performClick()

        composeTestRule.runOnIdle {
            (ShadowDialog.getLatestDialog() as ComponentDialog).onBackPressedDispatcher.onBackPressed()
        }

        composeTestRule.onNodeWithText("License of A").assertDoesNotExist()
        composeTestRule.onNodeWithText("libA").assertIsDisplayed()
    }

    @Test
    fun `GIVEN a license is shown WHEN the state is restored THEN the license is still shown`() {
        val restorationTester = StateRestorationTester(composeTestRule)
        restorationTester.setContent { LibrariesList(libraries = libraries) }
        composeTestRule.onNodeWithText("libA").performClick()

        restorationTester.emulateSavedInstanceStateRestore()

        composeTestRule.onNodeWithText("License of A").assertIsDisplayed()
    }

    @Test
    fun `WHEN a license contains web URLs THEN each one is turned into a link`() {
        val license = "See https://mozilla.org/MPL/2.0 or www.apache.org for details, not me@example.com"

        val links = license.withWebLinks().getLinkAnnotations(0, license.length)

        assertEquals(
            listOf(
                "https://mozilla.org/MPL/2.0" to "https://mozilla.org/MPL/2.0",
                "www.apache.org" to "http://www.apache.org",
            ),
            links.map { license.substring(it.start, it.end) to (it.item as LinkAnnotation.Url).url },
        )
    }

    @Test
    fun `WHEN a license has no web URLs THEN its text is unchanged and has no links`() {
        val license = "No links here"

        val result = license.withWebLinks()

        assertEquals(license, result.text)
        assertTrue(result.getLinkAnnotations(0, license.length).isEmpty())
    }
}
