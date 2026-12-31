/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import android.os.Looper
import androidx.appcompat.view.ContextThemeWrapper
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performSemanticsAction
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class ConnectionDetailsPanelTest {

    @get:Rule val composeTestRule = createEmptyComposeRule()

    private val context = ContextThemeWrapper(testContext, R.style.AppTheme)

    @Test
    fun `WHEN the panel is shown THEN the website and its connection security are shown`() {
        createPanel()

        composeTestRule.onNodeWithTag(ConnectionDetailsTestTags.SITE_TITLE).assertTextEquals("Mozilla")
        composeTestRule
            .onNodeWithTag(ConnectionDetailsTestTags.SECURITY_INFO)
            .assertTextEquals(testContext.getString(R.string.secure_connection))
    }

    @Test
    fun `WHEN the back button is clicked THEN the tracking protection panel is shown again`() {
        var wentBack = 0
        val panel = createPanel(goBack = { wentBack++ })

        composeTestRule
            .onNodeWithTag(ConnectionDetailsTestTags.DETAILS_BACK)
            .performSemanticsAction(SemanticsActions.OnClick)
        shadowOf(Looper.getMainLooper()).idle()

        assertEquals(1, wentBack)
        assertFalse(panel.isShowing)
    }

    private fun createPanel(goBack: () -> Unit = {}): ConnectionDetailsPanel =
        ConnectionDetailsPanel(
                context = context,
                tabTitle = "Mozilla",
                tabUrl = "https://www.mozilla.org/en-US/",
                isConnectionSecure = true,
                goBack = goBack,
            )
            .also {
                it.show()
                shadowOf(Looper.getMainLooper()).idle()
            }
}
