/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performSemanticsAction
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.ui.icons.R as iconsR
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
class ConnectionDetailsContentTest {

    @get:Rule val composeTestRule = createComposeRule()

    private var backClicks = 0

    private fun setContent(isConnectionSecure: Boolean) {
        composeTestRule.setContent {
            FocusTheme {
                ConnectionDetailsContent(
                    state =
                        ConnectionDetailsUiState(
                            title = "Mozilla",
                            url = "https://www.mozilla.org/en-US/",
                            isConnectionSecure = isConnectionSecure,
                        ),
                    onBackClick = { backClicks++ },
                )
            }
        }
    }

    @Test
    fun `WHEN the content is shown THEN the title and the full URL are shown`() {
        setContent(isConnectionSecure = true)

        composeTestRule.onNodeWithTag(ConnectionDetailsTestTags.SITE_TITLE).assertTextEquals("Mozilla")
        composeTestRule
            .onNodeWithTag(ConnectionDetailsTestTags.SITE_FULL_URL)
            .assertTextEquals("https://www.mozilla.org/en-US/")
        composeTestRule.onNodeWithTag(ConnectionDetailsTestTags.SITE_FAVICON).assertExists()
    }

    @Test
    fun `GIVEN a secure connection THEN the lock icon and the secure connection text are shown`() {
        setContent(isConnectionSecure = true)

        composeTestRule
            .onNodeWithTag(ConnectionDetailsTestTags.SECURITY_INFO)
            .assertTextEquals(testContext.getString(R.string.secure_connection))
            .assert(SemanticsMatcher.expectValue(SecurityIconKey, iconsR.drawable.mozac_ic_lock_24))
    }

    @Test
    fun `GIVEN a connection that is not secure THEN the warning icon and the not secure text are shown`() {
        setContent(isConnectionSecure = false)

        composeTestRule
            .onNodeWithTag(ConnectionDetailsTestTags.SECURITY_INFO)
            .assertTextEquals(testContext.getString(R.string.insecure_connection))
            .assert(SemanticsMatcher.expectValue(SecurityIconKey, iconsR.drawable.mozac_ic_warning_fill_24))
    }

    @Test
    fun `WHEN the back button is clicked THEN onBackClick is invoked`() {
        setContent(isConnectionSecure = true)

        composeTestRule
            .onNodeWithTag(ConnectionDetailsTestTags.DETAILS_BACK)
            .assertContentDescriptionEquals(testContext.getString(R.string.go_back))
            .performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(1, backClicks)
    }

    @Test
    fun `THEN the back button has a 48dp touch target`() {
        setContent(isConnectionSecure = true)

        val touchBounds =
            composeTestRule.onNodeWithTag(ConnectionDetailsTestTags.DETAILS_BACK).fetchSemanticsNode().touchBoundsInRoot
        with(composeTestRule.density) {
            assertEquals(48f, touchBounds.width.toDp().value, DP_TOLERANCE)
            assertEquals(48f, touchBounds.height.toDp().value, DP_TOLERANCE)
        }
    }

    private companion object {
        const val DP_TOLERANCE = 0.5f
    }
}
