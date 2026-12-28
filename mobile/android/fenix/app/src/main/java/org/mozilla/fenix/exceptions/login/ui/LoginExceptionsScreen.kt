/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.exceptions.login.ui

import androidx.compose.foundation.layout.Box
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
import androidx.compose.ui.tooling.preview.PreviewParameter
import mozilla.components.compose.base.annotation.FlexibleWindowPreview
import mozilla.components.compose.base.button.DestructiveButton
import mozilla.components.compose.base.list.FaviconListItem
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.compose.base.topappbar.TopAppBar
import mozilla.components.feature.logins.exceptions.LoginException
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.exceptions.login.ExceptionsFragmentState
import org.mozilla.fenix.exceptions.login.LoginExceptionsInteractor
import org.mozilla.fenix.exceptions.login.fakes.FakeLoginException
import org.mozilla.fenix.exceptions.login.fakes.FakeLoginExceptionsInteractor
import org.mozilla.fenix.theme.FirefoxTheme

internal const val LOGIN_EXCEPTIONS_LIST_TEST_TAG = "login_exceptions_list"
internal const val LOGIN_EXCEPTIONS_ITEM_TEST_TAG = "login_exceptions_item"

/**
 * The logins exceptions screen, listing the sites that are exempted from saving logins.
 *
 * @param state The [ExceptionsFragmentState] to display.
 * @param interactor The [LoginExceptionsInteractor] that handles user interactions.
 */
@Composable
internal fun LoginExceptionsScreen(
    state: ExceptionsFragmentState,
    interactor: LoginExceptionsInteractor,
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
            LoginExceptionsEmptyState(modifier = Modifier.padding(paddingValues))
        } else {
            LoginExceptionsList(
                items = state.items,
                interactor = interactor,
                modifier = Modifier.padding(paddingValues),
            )
        }
    }
}

@Composable
private fun LoginExceptionsEmptyState(modifier: Modifier = Modifier) {
    Box(modifier = modifier.fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
        Text(
            text =
                stringResource(
                    R.string.preferences_passwords_exceptions_description_empty_2,
                    stringResource(R.string.app_name),
                ),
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
}

@Composable
private fun LoginExceptionsList(
    items: List<LoginException>,
    interactor: LoginExceptionsInteractor,
    modifier: Modifier = Modifier,
) {
    LazyColumn(
        modifier = modifier.fillMaxSize().testTag(LOGIN_EXCEPTIONS_LIST_TEST_TAG),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        item {
            Text(
                text =
                    stringResource(
                        R.string.preferences_passwords_exceptions_description_2,
                        stringResource(R.string.app_name),
                    ),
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

        items(items = items, key = { it.id }) { exception ->
            FaviconListItem(
                label = exception.origin,
                url = exception.origin,
                modifier =
                    Modifier.width(FirefoxTheme.layout.size.containerMaxWidth)
                        .testTag("$LOGIN_EXCEPTIONS_ITEM_TEST_TAG.${exception.origin}"),
                iconPainter = painterResource(iconsR.drawable.mozac_ic_cross_24),
                iconDescription = stringResource(R.string.history_delete_item),
                onIconClick = { interactor.onDeleteOne(exception) },
            )
        }

        item {
            DestructiveButton(
                text = stringResource(R.string.preferences_passwords_exceptions_remove_all),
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

private class LoginExceptionsScreenPreviewParameterProvider :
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
                FakeLoginException(id = 1, origin = "https://www.mozilla.org"),
                FakeLoginException(id = 2, origin = "https://developer.mozilla.org"),
                FakeLoginException(id = 3, origin = "https://example.com"),
            )
    }
}

@FlexibleWindowPreview
@Composable
private fun LoginExceptionsScreenPreview(
    @PreviewParameter(LoginExceptionsScreenPreviewParameterProvider::class) state: ThemedValue<ExceptionsFragmentState>
) {
    FirefoxTheme(state.theme) {
        LoginExceptionsScreen(
            state = state.value,
            interactor = FakeLoginExceptionsInteractor(),
        )
    }
}
