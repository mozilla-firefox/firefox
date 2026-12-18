/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabstray.ui.tabpage

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.support.test.robolectric.testContext
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.tabstray.redux.state.TabsTrayState

@RunWith(AndroidJUnit4::class)
class SyncedTabsPageTest {

    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `GIVEN the user is signed out and the per-device Sync copy is enabled THEN the new description is displayed`() {
        setContent(isPerDeviceSyncCopyEnabled = true)

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.tab_manager_empty_synced_tabs_page_description_2))
            .assertIsDisplayed()
    }

    @Test
    fun `GIVEN the user is signed out and the per-device Sync copy is disabled THEN the old description is displayed`() {
        setContent(isPerDeviceSyncCopyEnabled = false)

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.tab_manager_empty_synced_tabs_page_description))
            .assertIsDisplayed()
    }

    private fun setContent(isPerDeviceSyncCopyEnabled: Boolean) {
        composeTestRule.setContent {
            SyncedTabsPage(
                state = TabsTrayState.SyncState(isSignedIn = false),
                isPerDeviceSyncCopyEnabled = isPerDeviceSyncCopyEnabled,
                onTabClick = {},
                onTabClose = { _, _ -> },
                onSignInClick = {},
                onSectionExpansionToggled = {},
            )
        }
    }
}
