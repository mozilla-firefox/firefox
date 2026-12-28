/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.open

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onChildren
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class OpenWithContentTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val clickedApps = mutableListOf<OpenWithApp>()
    private var installFirefoxClicks = 0

    private fun setContent(apps: List<OpenWithApp>, store: OpenWithApp?) {
        composeTestRule.setContent {
            FocusTheme {
                OpenWithContent(
                    state = OpenWithUiState(apps = apps, store = store),
                    onAppClick = { clickedApps.add(it) },
                    onInstallFirefoxClick = { installFirefoxClicks++ },
                )
            }
        }
    }

    @Test
    fun `WHEN the sheet is shown THEN the title and the apps list are displayed`() {
        setContent(apps = APPS, store = null)

        composeTestRule.onNodeWithText(testContext.getString(R.string.menu_open_with_a_browser2)).assertIsDisplayed()
        composeTestRule.onNodeWithTag(OpenWithTestTags.APPS).assertIsDisplayed()
    }

    @Test
    fun `GIVEN no store WHEN the sheet is shown THEN only the apps are listed, in the given order`() {
        setContent(apps = APPS, store = null)

        assertEquals(listOf("Opera", "Brave", "Chrome"), rowTexts())
        composeTestRule.onNodeWithText(testContext.getString(R.string.download_firefox)).assertDoesNotExist()
    }

    @Test
    fun `GIVEN a store WHEN the sheet is shown THEN the download Firefox row is listed last`() {
        setContent(apps = APPS, store = STORE)

        assertEquals(listOf("Opera", "Brave", "Chrome", testContext.getString(R.string.download_firefox)), rowTexts())
        composeTestRule.onNodeWithText(STORE.label).assertDoesNotExist()
    }

    @Test
    fun `WHEN an app is clicked THEN onAppClick is invoked with that app`() {
        setContent(apps = APPS, store = STORE)

        composeTestRule.onNodeWithText("Brave").performClick()

        assertEquals(listOf(APPS[1]), clickedApps)
        assertEquals(0, installFirefoxClicks)
    }

    @Test
    fun `WHEN the download Firefox row is clicked THEN onInstallFirefoxClick is invoked`() {
        setContent(apps = APPS, store = STORE)

        composeTestRule.onNodeWithText(testContext.getString(R.string.download_firefox)).performClick()

        assertEquals(1, installFirefoxClicks)
        assertEquals(emptyList<OpenWithApp>(), clickedApps)
    }

    private fun rowTexts(): List<String> =
        composeTestRule.onNodeWithTag(OpenWithTestTags.APPS).onChildren().fetchSemanticsNodes().map { node ->
            node.config.getOrNull(SemanticsProperties.Text).orEmpty().joinToString { it.text }
        }

    private companion object {
        val APPS =
            listOf("Opera", "Brave", "Chrome").map {
                OpenWithApp(packageName = "org.example.$it", activityName = "Main", label = it, icon = null)
            }
        val STORE =
            OpenWithApp(packageName = "com.android.vending", activityName = "Store", label = "Store", icon = null)
    }
}
