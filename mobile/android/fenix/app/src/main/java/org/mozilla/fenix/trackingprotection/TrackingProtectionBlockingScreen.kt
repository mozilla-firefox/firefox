/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.focusable
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.PreviewParameter
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.list.TextListItem
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.compose.base.topappbar.TopAppBar
import org.mozilla.fenix.R
import org.mozilla.fenix.compose.settings.SettingsSectionHeader
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * A read-only screen listing the types of trackers blocked by a tracking protection mode.
 *
 * @param protectionMode The [TrackingProtectionMode] whose name is used as the title.
 * @param blockedCategories The categories blocked by [protectionMode].
 * @param onNavigateUp Invoked when the navigate up button is clicked.
 */
@Composable
internal fun TrackingProtectionBlockingScreen(
    protectionMode: TrackingProtectionMode,
    blockedCategories: List<BlockedTrackerCategory>,
    onNavigateUp: () -> Unit,
) {
    val screenTitle = stringResource(protectionMode.titleRes)

    Scaffold(
        topBar = {
            TopAppBar(
                title = screenTitle,
                onNavigateUp = onNavigateUp,
            )
        },
        contentWindowInsets = WindowInsets(),
    ) { paddingValues ->
        Column(
            modifier = Modifier.padding(paddingValues).fillMaxSize().verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            SettingsSectionHeader(
                text = stringResource(R.string.enhanced_tracking_protection_blocked),
                modifier =
                    Modifier.width(FirefoxTheme.layout.size.containerMaxWidth)
                        .padding(
                            start = FirefoxTheme.layout.space.dynamic200,
                            top = FirefoxTheme.layout.space.static100,
                            end = FirefoxTheme.layout.space.dynamic200,
                            bottom = FirefoxTheme.layout.space.static200,
                        ),
            )

            blockedCategories.forEach { category ->
                BlockedTrackerCategoryItem(category = category)
            }
        }
    }
}

@Composable
private fun BlockedTrackerCategoryItem(category: BlockedTrackerCategory) {
    val interactionSource = remember { MutableInteractionSource() }

    // Focusable so that the list can be scrolled with a keyboard, as there is nothing to click.
    TextListItem(
        label = stringResource(category.titleRes),
        modifier =
            Modifier.width(FirefoxTheme.layout.size.containerMaxWidth)
                .indication(interactionSource, LocalIndication.current)
                .focusable(interactionSource = interactionSource)
                .semantics(mergeDescendants = true) {},
        maxLabelLines = Int.MAX_VALUE,
        description = stringResource(category.descriptionRes),
        maxDescriptionLines = Int.MAX_VALUE,
    )
}

private class TrackingProtectionModePreviewParameterProvider :
    ThemedValueProvider<TrackingProtectionMode>(
        baseValues = sequenceOf(TrackingProtectionMode.STANDARD, TrackingProtectionMode.STRICT),
        displayNames = listOf("Standard", "Strict"),
    )

@FlexibleWindowPreview
@Composable
private fun TrackingProtectionBlockingScreenPreview(
    @PreviewParameter(TrackingProtectionModePreviewParameterProvider::class) mode: ThemedValue<TrackingProtectionMode>
) {
    FirefoxTheme(mode.theme) {
        TrackingProtectionBlockingScreen(
            protectionMode = mode.value,
            blockedCategories =
                when (mode.value) {
                    TrackingProtectionMode.STANDARD ->
                        BlockedTrackerCategory.entries - BlockedTrackerCategory.TRACKING_CONTENT
                    else -> BlockedTrackerCategory.entries
                },
            onNavigateUp = {},
        )
    }
}
