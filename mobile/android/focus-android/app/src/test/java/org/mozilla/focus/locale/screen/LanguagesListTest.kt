/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.locale.screen

import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class LanguagesListTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val systemDefault = testContext.getString(R.string.preference_language_systemdefault)
    private val languages =
        listOf(
            Language(systemDefault, LanguageStorage.LOCALE_SYSTEM_DEFAULT, 0),
            Language("Deutsch", "de", 1),
            Language("Français", "fr", 2),
        )
    private val selectedLanguages = mutableListOf<Language>()

    private fun setContent(selectedTag: String) {
        composeTestRule.setContent {
            LanguagesList(
                languages = languages,
                selectedTag = selectedTag,
                onLanguageSelected = { selectedLanguages.add(it) },
                listState = rememberLazyListState(),
            )
        }
    }

    @Test
    fun `WHEN the list is shown THEN each language is a single radio button that exposes its position`() {
        setContent(selectedTag = "de")

        composeTestRule.onAllNodes(isSelectable()).assertCountEquals(languages.size)
        languages.forEachIndexed { index, language ->
            val semantics = composeTestRule.onNodeWithText(language.displayName!!).fetchSemanticsNode().config

            assertEquals(Role.RadioButton, semantics.getOrNull(SemanticsProperties.Role))
            assertEquals(index, semantics.getOrNull(SemanticsProperties.CollectionItemInfo)?.rowIndex)
        }
    }

    @Test
    fun `WHEN the list is shown THEN only the selected language is selected`() {
        setContent(selectedTag = "de")

        composeTestRule.onAllNodes(isSelected()).assertCountEquals(1)
        composeTestRule.onNodeWithText("Deutsch").assertIsSelected()
        composeTestRule.onNodeWithText(systemDefault).assertIsNotSelected()
    }

    @Test
    fun `WHEN a language is clicked THEN it is selected once`() {
        setContent(selectedTag = LanguageStorage.LOCALE_SYSTEM_DEFAULT)

        composeTestRule.onNodeWithText("Français").performClick()

        assertEquals(listOf(languages[2]), selectedLanguages)
    }

    @Test
    fun `WHEN the list is shown THEN each row keeps the minimum touch target height`() {
        setContent(selectedTag = "de")

        languages.forEach { language ->
            composeTestRule.onNodeWithText(language.displayName!!).assertHeightIsAtLeast(48.dp)
        }
    }
}
