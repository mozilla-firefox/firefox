/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.pageObjects

import android.os.SystemClock
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.test.platform.app.InstrumentationRegistry
import org.mozilla.fenix.helpers.HomeActivityIntentTestRule
import org.mozilla.fenix.helpers.TestAssetHelper.waitingTimeLong
import org.mozilla.fenix.helpers.TestHelper.waitForAppWindowToBeUpdated
import org.mozilla.fenix.settings.address.ui.edit.EditAddressTestTag
import org.mozilla.fenix.settings.creditcards.ui.CreditCardEditorTestTags
import org.mozilla.fenix.ui.efficiency.core.ElementResolution
import org.mozilla.fenix.ui.efficiency.core.WaitPolicy
import org.mozilla.fenix.ui.efficiency.core.driveUntil
import org.mozilla.fenix.ui.efficiency.core.waitFor
import org.mozilla.fenix.ui.efficiency.data.AddressDetails
import org.mozilla.fenix.ui.efficiency.data.CreditCardDetails
import org.mozilla.fenix.ui.efficiency.helpers.BasePage
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.navigation.NavigationGraph
import org.mozilla.fenix.ui.efficiency.navigation.NavigationOptions
import org.mozilla.fenix.ui.efficiency.navigation.NavigationStep
import org.mozilla.fenix.ui.efficiency.selectors.SettingsAutofillSelectors
import org.mozilla.fenix.ui.efficiency.selectors.SettingsSelectors

class SettingsAutofillPage(composeRule: AndroidComposeTestRule<HomeActivityIntentTestRule, *>) : BasePage(composeRule) {
    override val pageName = "SettingsAutofillPage"

    internal override fun registerNavigation(builder: NavigationGraph.Builder) {
        builder.register(
            from = pageName,
            to = "SettingsPage",
            steps = listOf(NavigationStep.Click(SettingsSelectors.GO_BACK_BUTTON)),
        )
    }

    override val selectorCatalog = SettingsAutofillSelectors

    // Narrow the return type to this page so callers can fluently chain page-specific helpers
    // (e.g. fillAndSaveAddress) directly off navigateToPage().
    override fun navigateToPage(
        url: String,
        forceNavigation: Boolean,
        navigationOptions: NavigationOptions,
    ): SettingsAutofillPage {
        super.navigateToPage(url = url, forceNavigation = forceNavigation, navigationOptions = navigationOptions)
        return this
    }

    /**
     * Open the "Add address" form, fill every field, and save — leaving the screen back on the Autofill list (asserted
     * via the "Manage addresses" button).
     *
     * Screen-specific flow (dropdown popups + soft-keyboard timing + scroll-to-save) is encapsulated here rather than
     * expressed as raw test steps, mirroring the legacy SettingsSubMenuAutofillRobot .fillAndSaveAddress. Text fields
     * go through mozEnterText. The Country/State dropdowns go through [selectDropdownOption], which waits for each
     * popup to close.
     */
    fun fillAndSaveAddress(address: AddressDetails): SettingsAutofillPage {
        // navigateToPage() returns as soon as the "Autofill" toolbar title renders, but the
        // preference list ("Add address" row) can lag a beat — poll for it before clicking so the
        // first attempt is deterministic (mozClick itself does not retry on a missing element).
        mozVerify(SettingsAutofillSelectors.ADD_ADDRESS_BUTTON)
        mozClick(SettingsAutofillSelectors.ADD_ADDRESS_BUTTON)
        composeRule.waitUntil(waitingTimeLong) {
            composeRule.onAllNodesWithTagCount(EditAddressTestTag.NAME_FIELD) > 0
        }

        mozEnterText(address.name, SettingsAutofillSelectors.ADDRESS_NAME_FIELD)
        mozEnterText(address.streetAddress, SettingsAutofillSelectors.ADDRESS_STREET_FIELD)
        mozEnterText(address.city, SettingsAutofillSelectors.ADDRESS_CITY_FIELD)

        // Country must be chosen before State, since the sub-region options depend on the country.
        selectDropdownOption(
            SettingsAutofillSelectors.ADDRESS_COUNTRY_DROPDOWN,
            SettingsAutofillSelectors.ADDRESS_COUNTRY_OPTION(address.countryCode),
        )
        selectDropdownOption(
            SettingsAutofillSelectors.ADDRESS_STATE_DROPDOWN,
            SettingsAutofillSelectors.ADDRESS_STATE_OPTION(address.stateCode),
        )
        composeRule.waitForIdle()

        mozEnterText(address.zipCode, SettingsAutofillSelectors.ADDRESS_ZIP_FIELD)
        waitForKeyboardDismiss()
        mozEnterText(address.phoneNumber, SettingsAutofillSelectors.ADDRESS_PHONE_FIELD)
        waitForKeyboardDismiss()
        mozEnterText(address.emailAddress, SettingsAutofillSelectors.ADDRESS_EMAIL_FIELD)
        waitForKeyboardDismiss()

        mozScrollTo(SettingsAutofillSelectors.ADDRESS_SAVE_BUTTON)
        mozClick(SettingsAutofillSelectors.ADDRESS_SAVE_BUTTON)

        mozVerify(SettingsAutofillSelectors.MANAGE_ADDRESSES_BUTTON)
        return this
    }

    /**
     * Fill the Add card form and save, leaving the Autofill list with one saved card (asserted via the "Manage cards"
     * button), mirroring the legacy SettingsSubMenuAutofillRobot.fillAndSaveCreditCard.
     *
     * The expiry month/year are dropdowns rather than text fields, so they reuse [selectDropdownOption] — the same
     * popup-drain handling the address Country/State fields need.
     */
    fun fillAndSaveCreditCard(card: CreditCardDetails): SettingsAutofillPage {
        mozVerify(SettingsAutofillSelectors.ADD_CREDIT_CARD_BUTTON)
        mozClick(SettingsAutofillSelectors.ADD_CREDIT_CARD_BUTTON)
        composeRule.waitUntil(waitingTimeLong) {
            composeRule.onAllNodesWithTagCount(CreditCardEditorTestTags.CARD_NUMBER_FIELD) > 0
        }

        mozEnterText(card.number, SettingsAutofillSelectors.CREDIT_CARD_NUMBER_FIELD)
        mozEnterText(card.nameOnCard, SettingsAutofillSelectors.CREDIT_CARD_NAME_FIELD)

        selectDropdownOption(
            SettingsAutofillSelectors.CREDIT_CARD_EXPIRATION_MONTH_DROPDOWN,
            SettingsAutofillSelectors.CREDIT_CARD_DROPDOWN_OPTION(card.expiryMonth),
        )
        selectDropdownOption(
            SettingsAutofillSelectors.CREDIT_CARD_EXPIRATION_YEAR_DROPDOWN,
            SettingsAutofillSelectors.CREDIT_CARD_DROPDOWN_OPTION(card.expiryYear),
        )
        waitForKeyboardDismiss()

        mozScrollTo(SettingsAutofillSelectors.CREDIT_CARD_SAVE_BUTTON)
        mozClick(SettingsAutofillSelectors.CREDIT_CARD_SAVE_BUTTON)

        mozVerify(SettingsAutofillSelectors.MANAGE_SAVED_CREDIT_CARDS_BUTTON)
        return this
    }

    /**
     * Assert the Credit cards section on the Autofill screen, mirroring the legacy
     * SettingsSubMenuAutofillRobot.verifyCreditCardsAutofillSection: the section title, the save-and-autofill option
     * with its summary and the sync button, then either "Manage cards" or "Add card" depending on whether a card is
     * saved, and finally the save-and-autofill toggle's state.
     */
    fun verifyCreditCardsAutofillSection(
        cardsAutofillEnabled: Boolean,
        userHasSavedCreditCard: Boolean,
    ): SettingsAutofillPage {
        mozVerify(SettingsAutofillSelectors.SETTINGS_AUTOFILL_TITLE)
        mozVerify(SettingsAutofillSelectors.CREDIT_CARDS_SECTION_TITLE)
        mozVerify(SettingsAutofillSelectors.SAVE_AND_AUTOFILL_CREDIT_CARDS_SUMMARY)
        mozVerify(SettingsAutofillSelectors.SYNC_CREDIT_CARDS_ACROSS_DEVICES_BUTTON)
        if (userHasSavedCreditCard) {
            mozVerify(SettingsAutofillSelectors.MANAGE_SAVED_CREDIT_CARDS_BUTTON)
        } else {
            mozVerify(SettingsAutofillSelectors.ADD_CREDIT_CARD_BUTTON)
        }
        if (cardsAutofillEnabled) {
            mozVerifyOptionSwitchIsChecked(SettingsAutofillSelectors.SAVE_AND_AUTOFILL_CREDIT_CARDS_OPTION)
        } else {
            mozVerifyOptionSwitchIsNotChecked(SettingsAutofillSelectors.SAVE_AND_AUTOFILL_CREDIT_CARDS_OPTION)
        }
        return this
    }

    /**
     * Open "Manage cards" and decline the optional prompt offering to secure saved cards behind a device lock, leaving
     * the screen on the Saved cards list.
     */
    fun openManageSavedCreditCards(): SettingsAutofillPage {
        mozClick(SettingsAutofillSelectors.MANAGE_SAVED_CREDIT_CARDS_BUTTON)
        mozClickIfPresent(SettingsAutofillSelectors.SECURED_CREDIT_CARDS_LATER_BUTTON)
        return this
    }

    /**
     * Assert the Saved cards list, mirroring the legacy verifySavedCreditCardsSection: the back button, the "Saved
     * cards" toolbar title, the "Add card" button, and the saved card's masked last digits and expiry.
     */
    fun verifySavedCreditCardsSection(lastDigits: String, expiryMonthAndYear: String): SettingsAutofillPage {
        mozVerify(SettingsSelectors.GO_BACK_BUTTON)
        mozVerify(SettingsAutofillSelectors.SAVED_CREDIT_CARDS_TOOLBAR_TITLE)
        mozVerify(SettingsAutofillSelectors.ADD_CREDIT_CARD_BUTTON)
        mozVerify(SettingsAutofillSelectors.SAVED_CREDIT_CARD_DETAIL(lastDigits))
        mozVerify(SettingsAutofillSelectors.SAVED_CREDIT_CARD_DETAIL(expiryMonthAndYear))
        return this
    }

    // --- Screen-specific Compose helpers (ported from SettingsSubMenuAutofillRobot) ---

    private fun AndroidComposeTestRule<HomeActivityIntentTestRule, *>.onAllNodesWithTagCount(tag: String): Int =
        onAllNodes(hasTestTag(tag)).fetchSemanticsNodes().size

    /** Opens [dropdown] and picks [option] from its popup. */
    private fun selectDropdownOption(dropdown: Selector, option: Selector) {
        waitForKeyboardDismiss()
        try {
            waitForPopupToDismiss()
        } catch (_: Throwable) {}
        composeRule.waitForIdle()

        driveUntil(
            verb = "open_dropdown",
            selector = option,
            attempts = 3,
            want = true,
            dumpOnFailure = true,
            // An option further down a long menu exists without being displayed.
            probe = { it.exists() },
            // Give a slow popup time to appear, since clicking the dropdown again would close it.
            settle = {
                val _ =
                    waitFor(
                        policy = WaitPolicy.Poll(timeout = 5_000),
                        probe = { locate(option, applyPreconditions = false) },
                        satisfied = { it is ElementResolution.Found },
                    )
            },
            step = { mozClick(dropdown) },
        )
        mozScrollTo(option)
        mozClick(option)
        waitForPopupToDismiss()
    }

    private fun waitForKeyboardDismiss(timeoutMs: Long = 15_000L) {
        dismissSoftKeyboard()
        waitForAppWindowToBeUpdated()
        val startTime = SystemClock.elapsedRealtime()
        while (SystemClock.elapsedRealtime() - startTime < timeoutMs) {
            if (!mozIsKeyboardVisible()) return
            SystemClock.sleep(300)
        }
    }

    private fun waitForPopupToDismiss(timeoutMs: Long = 10_000L) {
        composeRule.waitForIdle()
        val startTime = SystemClock.elapsedRealtime()
        while (SystemClock.elapsedRealtime() - startTime < timeoutMs) {
            // Compose's DropdownMenu renders into a separate popup window titled "Pop-Up".
            val hasPopup =
                InstrumentationRegistry.getInstrumentation().uiAutomation.windows.any {
                    it.title?.contains("Pop-Up", ignoreCase = true) == true
                }
            if (!hasPopup) return
            composeRule.waitForIdle()
            SystemClock.sleep(100)
        }
    }
}
