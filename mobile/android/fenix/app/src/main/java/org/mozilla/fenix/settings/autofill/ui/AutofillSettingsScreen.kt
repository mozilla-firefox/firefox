/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.autofill.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import androidx.navigation.compose.rememberNavController
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.base.list.IconListItem
import mozilla.components.compose.base.list.SwitchListItem
import mozilla.components.compose.base.list.TextListItem
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.concept.storage.Address
import mozilla.components.concept.storage.CreditCard
import mozilla.components.service.fxa.manager.FxaAccountManager
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.compose.settings.SettingsSectionHeader
import org.mozilla.fenix.debugsettings.addresses.FakeCreditCardsAddressesStorage.Companion.generateCreditCard
import org.mozilla.fenix.debugsettings.addresses.FakeCreditCardsAddressesStorage.Companion.toAddress
import org.mozilla.fenix.debugsettings.addresses.FakeCreditCardsAddressesStorage.Companion.toCreditCard
import org.mozilla.fenix.debugsettings.addresses.generateFakeAddressForLangTag
import org.mozilla.fenix.theme.FirefoxTheme

@Composable
internal fun AutofillSettingsScreen(
    buildStore: (NavHostController) -> AutofillSettingsStore,
    accountManager: FxaAccountManager?,
) {
    val navController = rememberNavController()
    val store = buildStore(navController)
    val state by store.stateFlow.collectAsState()

    DisposableEffect(Unit) {
        val authenticated = accountManager?.authenticatedAccount() != null
        val needsReauthentication = accountManager?.accountNeedsReauth() == true

        when {
            needsReauthentication -> {
                store.dispatch(AccountAuthenticationAction.Failed)
            }
            authenticated -> {
                store.dispatch(AccountAuthenticationAction.Authenticated)
            }
            !authenticated -> {
                store.dispatch(AccountAuthenticationAction.NotAuthenticated)
            }
        }

        onDispose {
            store.dispatch(ViewDisposed)
        }
    }

    Scaffold(
        topBar = {
            AutofillSettingsTopBar(store, state.isAddressFeatureEnabled)
        },
        contentWindowInsets = WindowInsets(0.dp),
    ) { paddingValues ->
        Column(modifier = Modifier.padding(paddingValues).fillMaxWidth().verticalScroll(rememberScrollState())) {
            Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static100))

            if (state.isAddressFeatureEnabled) {
                AutofillSettingsAddressSection(store)

                Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))

                HorizontalDivider()

                Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static300))
            }

            AutofillSettingsCreditCardSection(store = store, showHeader = state.isAddressFeatureEnabled)
        }
    }
}

@Composable
private fun AutofillSettingsTopBar(
    store: AutofillSettingsStore,
    isAddressFeatureEnabled: Boolean,
) {
    TopAppBar(
        windowInsets =
            WindowInsets(
                top = 0.dp,
                bottom = 0.dp,
            ),
        title = {
            Text(
                text =
                    if (isAddressFeatureEnabled) {
                        stringResource(R.string.preferences_autofill)
                    } else {
                        stringResource(R.string.preferences_credit_cards_2)
                    },
                style = FirefoxTheme.typography.headline5,
            )
        },
        navigationIcon = {
            IconButton(
                onClick = { store.dispatch(AutofillSettingsBackClicked) },
                contentDescription =
                    stringResource(R.string.autofill_settings_navigate_back_button_content_description),
            ) {
                Icon(
                    painter = painterResource(iconsR.drawable.mozac_ic_back_24),
                    contentDescription = null,
                )
            }
        },
    )
}

@Composable
private fun AutofillSettingsAddressSection(store: AutofillSettingsStore) {
    val state by store.stateFlow.collectAsState()

    SettingsSectionHeader(
        text = stringResource(id = R.string.preferences_addresses),
        modifier = Modifier.padding(horizontal = FirefoxTheme.layout.space.dynamic200),
    )

    Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))

    SwitchListItem(
        label = stringResource(id = R.string.preferences_addresses_save_and_autofill_addresses_2),
        checked = state.shouldAutofillAddressDetails,
        description = stringResource(id = R.string.preferences_addresses_save_and_autofill_addresses_summary_2),
        maxDescriptionLines = Int.MAX_VALUE,
        showSwitchAfter = true,
        onClick = { store.dispatch(ChangeAddressSaveFillPreference(!state.shouldAutofillAddressDetails)) },
    )

    Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))

    if (state.isAddressSyncEnabled) {
        if (state.accountAuthState == AccountAuthState.Authenticated) {
            SwitchListItem(
                label = stringResource(id = R.string.preferences_addresses_sync_addresses),
                checked = state.syncAddresses,
                showSwitchAfter = true,
            ) {
                store.dispatch(UpdateAddressesSyncStatus(!state.syncAddresses))
            }
        } else {
            TextListItem(
                label = stringResource(id = R.string.preferences_addresses_sync_addresses_across_devices),
                onClick = { store.dispatch(SyncAddressesAcrossDevicesClicked) },
            )
        }
    }

    Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))

    if (state.addresses.isEmpty()) {
        IconListItem(
            label = stringResource(R.string.preferences_addresses_add_address),
            beforeIconPainter = painterResource(iconsR.drawable.mozac_ic_plus_24),
            onClick = { store.dispatch(AddAddressClicked) },
        )
    } else {
        TextListItem(
            label = stringResource(id = R.string.preferences_addresses_manage_addresses),
            onClick = { store.dispatch(ManageAddressesClicked) },
        )
    }
}

@Composable
private fun AutofillSettingsCreditCardSection(
    store: AutofillSettingsStore,
    showHeader: Boolean,
) {
    val state by store.stateFlow.collectAsState()

    if (showHeader) {
        SettingsSectionHeader(
            text = stringResource(id = R.string.preferences_credit_cards_2),
            modifier = Modifier.padding(horizontal = FirefoxTheme.layout.space.dynamic200),
        )

        Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))
    }

    SwitchListItem(
        label = stringResource(id = R.string.preferences_credit_cards_save_and_autofill_cards_2),
        checked = state.shouldAutofillCreditCardDetails,
        description =
            stringResource(
                id = R.string.preferences_credit_cards_save_and_autofill_cards_summary_2,
                stringResource(id = R.string.app_name),
            ),
        maxDescriptionLines = Int.MAX_VALUE,
        showSwitchAfter = true,
    ) {
        store.dispatch(ChangeCardSaveFillPreference(!state.shouldAutofillCreditCardDetails))
    }

    if (state.isCreditCardSecurityCodeEnabled) {
        val saveSecurityCodes = state.shouldAutofillCreditCardDetails && state.shouldSaveCreditCardSecurityCode
        SaveSecurityCodesSwitch(checked = saveSecurityCodes, enabled = state.shouldAutofillCreditCardDetails) {
            store.dispatch(ChangeSaveSecurityCodesPreference(!saveSecurityCodes))
        }
    }

    Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static100))

    if (state.accountAuthState == AccountAuthState.Authenticated) {
        SwitchListItem(
            label = stringResource(id = R.string.preferences_credit_cards_sync_cards),
            checked = state.syncCreditCards,
            showSwitchAfter = true,
        ) {
            store.dispatch(UpdateCreditCardsSyncStatus(!state.syncCreditCards))
        }
    } else {
        TextListItem(
            label = stringResource(id = R.string.preferences_credit_cards_sync_cards_across_devices),
            onClick = { store.dispatch(SyncCardsAcrossDevicesClicked) },
        )
    }

    Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static100))

    if (state.creditCards.isEmpty()) {
        IconListItem(
            label = stringResource(R.string.credit_cards_add_card),
            beforeIconPainter = painterResource(iconsR.drawable.mozac_ic_plus_24),
            onClick = { store.dispatch(AddCardClicked) },
        )
    } else {
        TextListItem(
            label = stringResource(id = R.string.preferences_credit_cards_manage_saved_cards_2),
            onClick = { store.dispatch(ManageCreditCardsClicked) },
        )
    }
}

@Composable
private fun SaveSecurityCodesSwitch(checked: Boolean, enabled: Boolean, onClick: () -> Unit) {
    SwitchListItem(
        label = stringResource(id = R.string.preferences_credit_cards_save_security_codes),
        checked = checked,
        description =
            stringResource(
                id = R.string.preferences_credit_cards_save_security_codes_summary,
                stringResource(id = R.string.app_name),
            ),
        maxDescriptionLines = Int.MAX_VALUE,
        enabled = enabled,
        showSwitchAfter = true,
    ) {
        onClick()
    }
}

private data class AutofillSettingsScreenPreviewState(
    val addresses: List<Address> = emptyList(),
    val creditCards: List<CreditCard> = emptyList(),
    val accountAuthState: AccountAuthState = AccountAuthState.LoggedOut,
    val isAddressFeatureEnabled: Boolean = true,
)

private class AutofillSettingsScreenPreviewProvider :
    ThemedValueProvider<AutofillSettingsScreenPreviewState>(
        baseValues =
            sequenceOf(
                AutofillSettingsScreenPreviewState(),
                AutofillSettingsScreenPreviewState(
                    addresses = listOf("en-CA".generateFakeAddressForLangTag().toAddress()),
                    creditCards = listOf(generateCreditCard().toCreditCard()),
                ),
                AutofillSettingsScreenPreviewState(accountAuthState = AccountAuthState.Authenticated),
                AutofillSettingsScreenPreviewState(
                    creditCards = listOf(generateCreditCard().toCreditCard()),
                    isAddressFeatureEnabled = false,
                ),
            ),
        displayNames = listOf("No saved data", "Saved address and card", "Signed in", "Payment methods only"),
    )

@Composable
@FlexibleWindowPreview
private fun AutofillSettingsScreenPreview(
    @PreviewParameter(AutofillSettingsScreenPreviewProvider::class)
    state: ThemedValue<AutofillSettingsScreenPreviewState>
) {
    val store = { _: NavHostController ->
        AutofillSettingsStore(
            initialState =
                AutofillSettingsState.default.copy(
                    addresses = state.value.addresses,
                    creditCards = state.value.creditCards,
                    accountAuthState = state.value.accountAuthState,
                    isAddressFeatureEnabled = state.value.isAddressFeatureEnabled,
                    isAddressSyncEnabled = true,
                    isCreditCardSecurityCodeEnabled = true,
                )
        )
    }
    FirefoxTheme(state.theme) {
        AutofillSettingsScreen(
            buildStore = store,
            accountManager = null,
        )
    }
}
