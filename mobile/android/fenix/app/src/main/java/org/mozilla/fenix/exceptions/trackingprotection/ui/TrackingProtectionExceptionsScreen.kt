/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.exceptions.trackingprotection.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.tooling.preview.PreviewParameter
import mozilla.components.compose.base.LinkText
import mozilla.components.compose.base.LinkTextState
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.button.OutlinedButton
import mozilla.components.compose.base.list.FaviconListItem
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.compose.base.topappbar.TopAppBar
import mozilla.components.concept.engine.content.blocking.TrackingProtectionException
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.exceptions.trackingprotection.ExceptionsFragmentState
import org.mozilla.fenix.exceptions.trackingprotection.TrackingProtectionExceptionsInteractor
import org.mozilla.fenix.exceptions.trackingprotection.fakes.FakeTrackingProtectionException
import org.mozilla.fenix.exceptions.trackingprotection.fakes.FakeTrackingProtectionExceptionsInteractor
import org.mozilla.fenix.theme.FirefoxTheme

internal const val TRACKING_PROTECTION_EXCEPTIONS_LIST_TEST_TAG = "tracking_protection_exceptions_list"
internal const val TRACKING_PROTECTION_EXCEPTIONS_ITEM_TEST_TAG = "tracking_protection_exceptions_item"

/**
 * The tracking protection exceptions screen, listing the sites that are exempted from tracking protection.
 *
 * @param state The [ExceptionsFragmentState] to display.
 * @param interactor The [TrackingProtectionExceptionsInteractor] that handles user interactions.
 */
@Composable
internal fun TrackingProtectionExceptionsScreen(
    state: ExceptionsFragmentState,
    interactor: TrackingProtectionExceptionsInteractor,
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = stringResource(R.string.preference_exceptions),
                onNavigateUp = interactor::onNavigateUp,
            )
        },
        contentWindowInsets = WindowInsets(),
    ) { paddingValues ->
        if (state.items.isEmpty()) {
            TrackingProtectionExceptionsEmptyState(
                onLearnMore = interactor::onLearnMore,
                modifier = Modifier.padding(paddingValues),
            )
        } else {
            TrackingProtectionExceptionsList(
                items = state.items,
                interactor = interactor,
                modifier = Modifier.padding(paddingValues),
            )
        }
    }
}

@Composable
private fun TrackingProtectionExceptionsEmptyState(
    onLearnMore: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(modifier = modifier.fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
        Column(
            modifier =
                Modifier.width(FirefoxTheme.layout.size.containerMaxWidth)
                    .padding(
                        start = FirefoxTheme.layout.space.dynamic200,
                        top = FirefoxTheme.layout.space.static100,
                        end = FirefoxTheme.layout.space.dynamic200,
                        bottom = FirefoxTheme.layout.space.static200,
                    )
        ) {
            Text(
                text = stringResource(R.string.exceptions_empty_message_description),
                color = MaterialTheme.colorScheme.onSurface,
                style = FirefoxTheme.typography.body1,
            )

            val learnMore = stringResource(R.string.exceptions_empty_message_learn_more_link)
            LinkText(
                text = learnMore,
                linkTextStates = listOf(LinkTextState(text = learnMore, url = "", onClick = { onLearnMore() })),
                style = FirefoxTheme.typography.body1,
                linkTextDecoration = TextDecoration.Underline,
                shouldApplyAccessibleSize = true,
            )
        }
    }
}

@Composable
private fun TrackingProtectionExceptionsList(
    items: List<TrackingProtectionException>,
    interactor: TrackingProtectionExceptionsInteractor,
    modifier: Modifier = Modifier,
) {
    LazyColumn(
        modifier = modifier.fillMaxSize().testTag(TRACKING_PROTECTION_EXCEPTIONS_LIST_TEST_TAG),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        item {
            Text(
                text = stringResource(R.string.enhanced_tracking_protection_exceptions),
                modifier =
                    Modifier.width(FirefoxTheme.layout.size.containerMaxWidth)
                        .padding(
                            start = FirefoxTheme.layout.space.dynamic200,
                            top = FirefoxTheme.layout.space.static100,
                            end = FirefoxTheme.layout.space.dynamic200,
                            bottom = FirefoxTheme.layout.space.static200,
                        ),
                color = MaterialTheme.colorScheme.onSurface,
                style = FirefoxTheme.typography.body1,
            )
        }

        // The same URL can be excepted in both normal and private mode, so it can't be used as a key.
        items(items = items) { exception ->
            FaviconListItem(
                label = exception.url,
                url = exception.url,
                modifier =
                    Modifier.width(FirefoxTheme.layout.size.containerMaxWidth)
                        .testTag("$TRACKING_PROTECTION_EXCEPTIONS_ITEM_TEST_TAG.${exception.url}"),
                iconPainter = painterResource(iconsR.drawable.mozac_ic_cross_24),
                iconDescription = stringResource(R.string.history_delete_item),
                onIconClick = { interactor.onDeleteOne(exception) },
            )
        }

        item {
            OutlinedButton(
                text = stringResource(R.string.preferences_tracking_protection_exceptions_turn_on_for_all),
                modifier =
                    Modifier.width(FirefoxTheme.layout.size.containerMaxWidth)
                        .padding(
                            start = FirefoxTheme.layout.space.dynamic200,
                            top = FirefoxTheme.layout.space.static300,
                            end = FirefoxTheme.layout.space.dynamic200,
                            bottom = FirefoxTheme.layout.space.static200,
                        ),
                onClick = interactor::onDeleteAll,
            )
        }
    }
}

private class TrackingProtectionExceptionsScreenPreviewParameterProvider :
    ThemedValueProvider<ExceptionsFragmentState>(
        baseValues =
            sequenceOf(
                ExceptionsFragmentState(items = exceptions),
                ExceptionsFragmentState(items = emptyList()),
            ),
        displayNames = listOf("Exceptions", "Empty"),
    ) {
    private companion object {
        val exceptions =
            listOf(
                FakeTrackingProtectionException(url = "https://www.mozilla.org"),
                FakeTrackingProtectionException(url = "https://developer.mozilla.org"),
                FakeTrackingProtectionException(url = "https://example.com"),
            )
    }
}

@FlexibleWindowPreview
@Composable
private fun TrackingProtectionExceptionsScreenPreview(
    @PreviewParameter(TrackingProtectionExceptionsScreenPreviewParameterProvider::class)
    state: ThemedValue<ExceptionsFragmentState>
) {
    FirefoxTheme(state.theme) {
        TrackingProtectionExceptionsScreen(
            state = state.value,
            interactor = FakeTrackingProtectionExceptionsInteractor(),
        )
    }
}
