/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.crash.ui

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onChildren
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.lib.crash.R
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CrashListTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val crash =
        CrashListItem(
            uuid = "15b666ae-fc9d-41d1-a5c0-8af6961a22d4",
            stacktrace = "java.lang.RuntimeException: Boom\n\tat Foo.bar(Foo.kt:1)",
            createdAt = CREATED_AT,
            reports =
                listOf(
                    CrashListItem.Report(serviceName = "Sentry", url = "https://sentry.example/1"),
                    CrashListItem.Report(serviceName = "socorro", url = null),
                ),
        )

    private val emptyText = testContext.getString(R.string.mozac_lib_crash_no_crashes)

    private fun footer() = composeTestRule.onNodeWithText(" - Share", substring = true, useUnmergedTree = true)

    /** Returns the texts of the links in the shown crash's footer, in the order they appear in it. */
    private fun footerLinkTexts(): List<String> {
        val layouts = mutableListOf<TextLayoutResult>()
        footer().performSemanticsAction(SemanticsActions.GetTextLayoutResult) { getLayouts ->
            check(getLayouts(layouts)) { "The footer has no text layout" }
        }
        val text = layouts.single().layoutInput.text
        return text.getLinkAnnotations(0, text.length).sortedBy { it.start }.map { text.substring(it.start, it.end) }
    }

    /**
     * Clicks the link over [linkText] in the shown crash's footer. Each link of a text has its own semantics node, a
     * child of the text's node in the order of the links in the text.
     */
    private fun clickFooterLink(linkText: String) {
        val linkTexts = footerLinkTexts()
        val linkIndex = linkTexts.indexOf(linkText)
        check(linkIndex >= 0) { "No link over \"$linkText\" in $linkTexts" }
        val footer = footer()
        footer.onChildren()[linkIndex].performSemanticsAction(SemanticsActions.OnClick)
    }

    @Test
    fun `WHEN the crashes are not loaded THEN nothing is shown`() {
        composeTestRule.setContent {
            CrashList(crashes = null, onShareClick = {}, onCrashReportClick = {})
        }

        composeTestRule.onNodeWithText(emptyText).assertDoesNotExist()
        composeTestRule.onNodeWithText(crash.uuid).assertDoesNotExist()
    }

    @Test
    fun `WHEN there are no crashes THEN the empty state is shown`() {
        composeTestRule.setContent {
            CrashList(crashes = emptyList(), onShareClick = {}, onCrashReportClick = {})
        }

        composeTestRule.onNodeWithText(emptyText).assertIsDisplayed()
    }

    @Test
    fun `WHEN there are crashes THEN their id, title and footer are shown`() {
        val nativeCrash =
            CrashListItem(
                uuid = "9d0f2b8e-3c41-4f7a-8a52-1e6d0c7b4a90",
                stacktrace = "<native crash>",
                createdAt = CREATED_AT,
                reports = emptyList(),
            )
        composeTestRule.setContent {
            CrashList(crashes = listOf(crash, nativeCrash), onShareClick = {}, onCrashReportClick = {})
        }

        composeTestRule.onNodeWithText(crash.uuid).assertIsDisplayed()
        composeTestRule.onNodeWithText("java.lang.RuntimeException: Boom").assertIsDisplayed()
        composeTestRule.onNodeWithText(" - Share - Sentry socorro", substring = true).assertIsDisplayed()
        composeTestRule.onNodeWithText(nativeCrash.uuid).assertIsDisplayed()
        composeTestRule.onNodeWithText("<native crash>").assertIsDisplayed()
        composeTestRule.onNodeWithText(emptyText).assertDoesNotExist()
        composeTestRule.onAllNodes(hasClickAction()).assertCountEquals(3)
    }

    @Test
    fun `WHEN the share link is clicked THEN the crash is shared`() {
        var sharedCrash: CrashListItem? = null
        var openedUrl: String? = null
        composeTestRule.setContent {
            CrashList(
                crashes = listOf(crash),
                onShareClick = { sharedCrash = it },
                onCrashReportClick = { openedUrl = it },
            )
        }

        clickFooterLink(testContext.getString(R.string.mozac_lib_crash_share))

        assertEquals(crash, sharedCrash)
        assertNull(openedUrl)
    }

    @Test
    fun `WHEN a report link is clicked THEN its URL is opened`() {
        var sharedCrash: CrashListItem? = null
        var openedUrl: String? = null
        composeTestRule.setContent {
            CrashList(
                crashes = listOf(crash),
                onShareClick = { sharedCrash = it },
                onCrashReportClick = { openedUrl = it },
            )
        }

        clickFooterLink("Sentry")

        assertEquals("https://sentry.example/1", openedUrl)
        assertNull(sharedCrash)
    }

    @Test
    fun `WHEN a report has no URL THEN its service name is shown but is not a link`() {
        composeTestRule.setContent {
            CrashList(crashes = listOf(crash), onShareClick = {}, onCrashReportClick = {})
        }

        composeTestRule.onNodeWithText(" - Share - Sentry socorro", substring = true).assertIsDisplayed()
        assertEquals(listOf(testContext.getString(R.string.mozac_lib_crash_share), "Sentry"), footerLinkTexts())
    }

    private companion object {
        const val CREATED_AT = 1_700_000_000_000L
    }
}
