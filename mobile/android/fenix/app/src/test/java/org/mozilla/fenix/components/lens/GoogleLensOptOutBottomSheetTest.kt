/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.lens

import android.content.Context
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.compose.base.theme.Theme
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

@RunWith(AndroidJUnit4::class)
class GoogleLensOptOutBottomSheetTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val resources
        get() = ApplicationProvider.getApplicationContext<Context>().resources

    private val title
        get() = resources.getString(R.string.lens_opt_out_title)

    private val description
        get() = resources.getString(R.string.lens_opt_out_description)

    private val settingsLink
        get() = resources.getString(R.string.lens_opt_out_settings_link)

    private val tryGoogleLens
        get() = resources.getString(R.string.lens_opt_out_try_google_lens_button)

    private val scanQrCode
        get() = resources.getString(R.string.lens_opt_out_scan_qr_code_button)

    private val alwaysUseQrScanner
        get() = resources.getString(R.string.lens_opt_out_always_use_qr_scanner_button)

    private var tryGoogleLensClicked = false
    private var scanQrCodeClicked = false
    private var alwaysUseQrScannerClicked = false
    private var settingsClicked = false

    @Test
    fun `WHEN the sheet content is shown THEN the title, description, link and all three buttons are displayed`() {
        setContent()

        composeTestRule.onNodeWithText(title).assertIsDisplayed()
        composeTestRule.onNodeWithText(description).assertIsDisplayed()
        composeTestRule.onNodeWithContentDescription(settingsLink, substring = true).assertIsDisplayed()
        composeTestRule.onNodeWithText(tryGoogleLens).assertIsDisplayed()
        composeTestRule.onNodeWithText(scanQrCode).assertIsDisplayed()
        composeTestRule.onNodeWithText(alwaysUseQrScanner).assertIsDisplayed()
    }

    @Test
    fun `WHEN the sheet is shown in the dark theme THEN its content is displayed`() {
        setContent(theme = Theme.Dark)

        composeTestRule.onNodeWithText(title).assertIsDisplayed()
        composeTestRule.onNodeWithText(tryGoogleLens).assertIsDisplayed()
    }

    @Test
    fun `WHEN the sheet is shown in the private theme THEN its content is displayed`() {
        setContent(theme = Theme.Private)

        composeTestRule.onNodeWithText(title).assertIsDisplayed()
        composeTestRule.onNodeWithText(tryGoogleLens).assertIsDisplayed()
    }

    @Test
    fun `GIVEN the sheet content is shown WHEN try Google Lens is tapped THEN only the try Google Lens callback is invoked`() {
        setContent()

        composeTestRule.onNodeWithText(tryGoogleLens).performClick()

        assertTrue(tryGoogleLensClicked)
        assertFalse(scanQrCodeClicked)
        assertFalse(alwaysUseQrScannerClicked)
        assertFalse(settingsClicked)
    }

    @Test
    fun `GIVEN the sheet content is shown WHEN scan a QR code is tapped THEN only the scan a QR code callback is invoked`() {
        setContent()

        composeTestRule.onNodeWithText(scanQrCode).performClick()

        assertTrue(scanQrCodeClicked)
        assertFalse(tryGoogleLensClicked)
        assertFalse(alwaysUseQrScannerClicked)
        assertFalse(settingsClicked)
    }

    @Test
    fun `GIVEN the sheet content is shown WHEN always use a QR code scanner is tapped THEN only the always use a QR code scanner callback is invoked`() {
        setContent()

        composeTestRule.onNodeWithText(alwaysUseQrScanner).performClick()

        assertTrue(alwaysUseQrScannerClicked)
        assertFalse(tryGoogleLensClicked)
        assertFalse(scanQrCodeClicked)
        assertFalse(settingsClicked)
    }

    @Test
    fun `GIVEN the sheet content is shown WHEN the settings link is tapped THEN only the settings callback is invoked`() {
        setContent()

        composeTestRule
            .onNodeWithContentDescription(settingsLink, substring = true)
            .performSemanticsAction(SemanticsActions.OnClick)

        assertTrue(settingsClicked)
        assertFalse(tryGoogleLensClicked)
        assertFalse(scanQrCodeClicked)
        assertFalse(alwaysUseQrScannerClicked)
    }

    private fun setContent(theme: Theme = Theme.Light) {
        composeTestRule.setContent {
            // Explicit theme: the default provider reads the AppStore, which is mocked here.
            FirefoxTheme(theme = theme) {
                GoogleLensOptOutBottomSheet(
                    onRequestDismiss = {},
                    onTryGoogleLensClick = { tryGoogleLensClicked = true },
                    onScanQrCodeClick = { scanQrCodeClicked = true },
                    onAlwaysUseQrScannerClick = { alwaysUseQrScannerClicked = true },
                    onSettingsClick = { settingsClicked = true },
                )
            }
        }
    }
}
