/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewLightDark
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.base.button.LongPressIconButton
import mozilla.components.compose.base.menu.CustomPlacementPopup
import mozilla.components.compose.base.menu.CustomPlacementPopupVerticalContent
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.base.theme.acornPrivateColorScheme
import mozilla.components.compose.base.theme.privateColorPalette
import mozilla.components.compose.browser.toolbar.concept.BrowserToolbarTestTags.TABS_COUNTER
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarInteraction
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarInteraction.BrowserToolbarEvent
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarInteraction.BrowserToolbarMenu
import mozilla.components.compose.browser.toolbar.store.BrowserToolbarInteraction.CombinedEventAndMenu
import mozilla.components.ui.tabcounter.TabCounter

/**
 * Composable that delegates to an AndroidView to display a tab counter button and optionally a menu.
 *
 * @param count The number of tabs to display in the tab counter.
 * @param showPrivacyMask Whether ot not to decorate this button with a privacy mask top-right image.
 * @param onClick [BrowserToolbarInteraction] describing how to handle this button being clicked.
 * @param onLongClick Optional [BrowserToolbarInteraction] describing how to handle this button being long clicked.
 * @param onInteraction Callback for handling [BrowserToolbarEvent]s on user interactions.
 */
@Composable
fun TabCounter(
    count: Int,
    showPrivacyMask: Boolean,
    onClick: BrowserToolbarEvent,
    onLongClick: BrowserToolbarInteraction?,
    onInteraction: (BrowserToolbarEvent) -> Unit,
) {
    val shouldReactToLongClicks = remember(onLongClick) { onLongClick != null }
    var showMenu by remember { mutableStateOf(false) }

    // Wrapping the TabCounterView in our button composables to ensure the proper ripple effect.
    when (shouldReactToLongClicks) {
        true ->
            LongPressIconButton(
                onClick = { onInteraction(onClick) },
                onLongClick = {
                    when (onLongClick) {
                        is BrowserToolbarEvent -> onInteraction(onLongClick)
                        is BrowserToolbarMenu -> showMenu = true
                        is CombinedEventAndMenu -> {
                            onInteraction(onLongClick.event)
                            showMenu = true
                        }
                        null -> {
                            // no-op. This case is not possible. Just making the compiler happy.
                        }
                    }
                },
                contentDescription = "", // Set internally by the TabCounter View for every count change.
                modifier =
                    Modifier.semantics(mergeDescendants = true) {
                        testTag = TABS_COUNTER
                    },
            ) {
                TabCounter(count, showPrivacyMask)

                CustomPlacementPopup(
                    isVisible = showMenu,
                    onDismissRequest = { showMenu = false },
                ) {
                    onLongClick?.let {
                        CustomPlacementPopupVerticalContent {
                            it.toMenuItems().forEach { menuItem ->
                                menuItemComposable(menuItem) { event ->
                                        showMenu = false
                                        onInteraction(event)
                                    }
                                    .invoke()
                            }
                        }
                    }
                }
            }

        false ->
            IconButton(
                onClick = { onInteraction(onClick) },
                contentDescription = "", // Set internally by the TabCounter View for every count change.
            ) {
                TabCounter(count, showPrivacyMask)
            }
    }
}

@PreviewLightDark
@Composable
private fun TabCounterPreview() {
    AcornTheme {
        Surface {
            Column(verticalArrangement = Arrangement.spacedBy(AcornTheme.layout.space.static50)) {
                TabCounter(
                    count = 3,
                    showPrivacyMask = true,
                    onClick = object : BrowserToolbarEvent {},
                    onLongClick = null,
                    onInteraction = {},
                )

                TabCounter(
                    count = 234,
                    showPrivacyMask = false,
                    onClick = object : BrowserToolbarEvent {},
                    onLongClick = null,
                    onInteraction = {},
                )
            }
        }
    }
}

@Preview
@Composable
private fun TabCounterPrivatePreview() {
    AcornTheme(
        colors = privateColorPalette,
        colorScheme = acornPrivateColorScheme(),
    ) {
        Surface {
            Column(verticalArrangement = Arrangement.spacedBy(AcornTheme.layout.space.static50)) {
                TabCounter(
                    count = 3,
                    showPrivacyMask = true,
                    onClick = object : BrowserToolbarEvent {},
                    onLongClick = null,
                    onInteraction = {},
                )

                TabCounter(
                    count = 234,
                    showPrivacyMask = false,
                    onClick = object : BrowserToolbarEvent {},
                    onLongClick = null,
                    onInteraction = {},
                )
            }
        }
    }
}
