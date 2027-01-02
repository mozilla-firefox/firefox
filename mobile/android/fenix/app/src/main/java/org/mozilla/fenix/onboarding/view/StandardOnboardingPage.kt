/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.onboarding.view

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.button.FilledButton
import mozilla.components.compose.base.button.OutlinedButton
import mozilla.components.compose.base.utils.parseHtml
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

private val CONTENT_IMAGE_HEIGHT = 176.dp
private val BUTTON_ICON_SIZE = 18.dp

/**
 * A composable for displaying onboarding page content.
 *
 * @param pageState [OnboardingPageState] The page content that's displayed.
 */
@Composable
fun StandardOnboardingPage(pageState: OnboardingPageState) {
    OnboardingCard(
        isSmallDevice = pageState.isSmallDevice,
        footer = { Footer(pageState) },
    ) {
        Content(pageState)
    }

    LaunchedEffect(Unit) {
        pageState.onRecordImpressionEvent()
    }
}

@Composable
private fun SecondaryButton(
    title: String,
    secondaryButton: Action,
) {
    OutlinedButton(
        modifier =
            Modifier.width(width = FirefoxTheme.layout.size.maxWidth.small).semantics {
                testTag = title + "onboarding_card.negative_button"
            },
        text = secondaryButton.text,
        onClick = hapticOnClick(secondaryButton.onClick),
        icon = secondaryButton.leadingIconRes?.let { painterResource(it) },
        iconModifier = Modifier.size(BUTTON_ICON_SIZE),
    )
}

@Composable
private fun Content(pageState: OnboardingPageState) {
    Text(
        text = pageState.title,
        style = FirefoxTheme.typography.headline6,
    )

    Box(
        modifier = Modifier.height(CONTENT_IMAGE_HEIGHT).fillMaxWidth(),
        contentAlignment = Alignment.Center,
    ) {
        Image(
            painter = painterResource(pageState.imageRes),
            contentDescription = null, // Decorative only
        )
    }

    val description = remember(pageState.description) { parseHtml(pageState.description) }
    Text(
        text = description,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        style = FirefoxTheme.typography.subtitle1,
    )
}

@Composable
private fun Footer(pageState: OnboardingPageState) {
    pageState.secondaryButton?.let {
        SecondaryButton(title = pageState.title, secondaryButton = it)
    }

    FilledButton(
        modifier =
            Modifier.width(width = FirefoxTheme.layout.size.maxWidth.small).semantics {
                testTag = pageState.title + "onboarding_card.positive_button"
            },
        text = pageState.primaryButton.text,
        onClick = hapticOnClick(pageState.primaryButton.onClick),
        icon = pageState.primaryButton.leadingIconRes?.let { painterResource(it) },
        iconModifier = Modifier.size(BUTTON_ICON_SIZE),
    )
}

@PreviewLightDark
@Composable
private fun StandardOnboardingPageSetToDefaultPreview() {
    FirefoxTheme {
        StandardOnboardingPage(
            pageState =
                OnboardingPageState(
                    imageRes = R.drawable.nova_onboarding_set_to_default,
                    title = stringResource(R.string.nova_onboarding_set_to_default_title_2),
                    description = stringResource(R.string.nova_onboarding_set_to_default_subtitle),
                    primaryButton =
                        Action(
                            text = stringResource(R.string.nova_onboarding_set_to_default_button),
                            onClick = {},
                        ),
                    secondaryButton =
                        Action(
                            text = stringResource(R.string.nova_onboarding_negative_button),
                            onClick = {},
                        ),
                    onRecordImpressionEvent = {},
                )
        )
    }
}

@PreviewLightDark
@Composable
private fun StandardOnboardingPageSyncPreview() {
    FirefoxTheme {
        StandardOnboardingPage(
            pageState =
                OnboardingPageState(
                    imageRes = R.drawable.nova_onboarding_sync,
                    title = stringResource(R.string.nova_onboarding_sync_title),
                    description = stringResource(R.string.nova_onboarding_sync_subtitle),
                    primaryButton =
                        Action(
                            text = stringResource(R.string.nova_onboarding_sync_button),
                            onClick = {},
                        ),
                    secondaryButton =
                        Action(
                            text = stringResource(R.string.nova_onboarding_negative_button),
                            onClick = {},
                        ),
                    onRecordImpressionEvent = {},
                )
        )
    }
}

@PreviewLightDark
@Composable
private fun StandardOnboardingPageNotificationPreview() {
    FirefoxTheme {
        StandardOnboardingPage(
            pageState =
                OnboardingPageState(
                    imageRes = R.drawable.nova_onboarding_notifications,
                    title = stringResource(R.string.nova_onboarding_notifications_title),
                    description = stringResource(R.string.nova_onboarding_notifications_subtitle),
                    primaryButton =
                        Action(
                            text = stringResource(R.string.nova_onboarding_notifications_button),
                            onClick = {},
                        ),
                    secondaryButton =
                        Action(
                            text = stringResource(R.string.nova_onboarding_negative_button),
                            onClick = {},
                        ),
                    onRecordImpressionEvent = {},
                )
        )
    }
}

@PreviewLightDark
@Composable
private fun StandardOnboardingPageSyncPairingPreview() {
    FirefoxTheme {
        StandardOnboardingPage(
            pageState =
                OnboardingPageState(
                    imageRes = R.drawable.nova_onboarding_sync_qr,
                    title = stringResource(R.string.nova_onboarding_sync_pairing_title),
                    description = stringResource(R.string.nova_onboarding_sync_pairing_body),
                    primaryButton =
                        Action(
                            text = stringResource(R.string.nova_onboarding_sync_pairing_scan_button),
                            onClick = {},
                            leadingIconRes = iconsR.drawable.mozac_ic_qr_code_24,
                        ),
                    secondaryButton =
                        Action(
                            text = stringResource(R.string.nova_onboarding_sync_pairing_email_button),
                            onClick = {},
                        ),
                    onRecordImpressionEvent = {},
                )
        )
    }
}
