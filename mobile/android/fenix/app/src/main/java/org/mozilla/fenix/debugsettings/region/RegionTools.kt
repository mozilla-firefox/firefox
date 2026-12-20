/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.debugsettings.region

import android.content.Context
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.core.content.edit
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.flow.map
import mozilla.components.browser.state.action.SearchAction
import mozilla.components.browser.state.search.RegionState
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.compose.base.button.FilledButton
import mozilla.components.compose.base.textfield.TextField
import mozilla.components.compose.base.theme.PreviewThemeProvider
import mozilla.components.compose.base.theme.Theme
import org.mozilla.fenix.Config
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

private const val DEFAULT_REGION = "XX"
private const val MAX_REGION_LENGTH = 2

// This is copied from Region manager
private const val PREFERENCE_FILE = "mozac_feature_search_region"
private const val PREFERENCE_KEY_HOME_REGION = "region.home"

/** Region UI that display region related tools. */
@Composable
@Suppress("LongMethod")
fun RegionTools(browserStore: BrowserStore) {
    val region by remember {
        browserStore.stateFlow.map { state ->
            state.search.region ?: RegionState.Default
        }
    }
        .collectAsState(initial = RegionState.Default)
    val viewModel: RegionToolsViewModel = viewModel()
    val homeRegion = viewModel.homeRegion
    val currentRegion = viewModel.currentRegion

    Surface {
        Column(
            modifier =
                Modifier.padding(all = FirefoxTheme.layout.space.static200)
                    .verticalScroll(state = rememberScrollState())
        ) {
            Text(
                text = stringResource(R.string.debug_drawer_regin_tools_description),
                style = FirefoxTheme.typography.headline8,
            )

            Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))

            Text(
                text = stringResource(R.string.debug_drawer_home_region_label),
                style = FirefoxTheme.typography.caption,
                modifier = Modifier.padding(FirefoxTheme.layout.space.static50),
            )

            Text(
                text = region.home,
                modifier = Modifier.padding(FirefoxTheme.layout.space.static50),
                style = FirefoxTheme.typography.body1,
            )

            Text(
                text = stringResource(R.string.debug_drawer_current_region_label),
                style = FirefoxTheme.typography.caption,
                modifier = Modifier.padding(FirefoxTheme.layout.space.static50),
            )

            Text(
                text = region.current,
                modifier = Modifier.padding(FirefoxTheme.layout.space.static50),
                style = FirefoxTheme.typography.body1,
            )

            Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))

            TextField(
                value = viewModel.homeRegion,
                onValueChange = {
                    it.validRegionInput(MAX_REGION_LENGTH)?.let { verifiedInput ->
                        viewModel.homeRegion = verifiedInput
                    }
                },
                placeholder = "",
                errorText = "",
                modifier = Modifier.fillMaxWidth().padding(FirefoxTheme.layout.space.static50),
                label = stringResource(R.string.debug_drawer_override_home_region_label),
            )

            TextField(
                value = viewModel.currentRegion,
                onValueChange = {
                    it.validRegionInput(MAX_REGION_LENGTH)?.let { verifiedInput ->
                        viewModel.currentRegion = verifiedInput
                    }
                },
                placeholder = "",
                errorText = "",
                modifier = Modifier.fillMaxWidth().padding(FirefoxTheme.layout.space.static50),
                label = stringResource(R.string.debug_drawer_override_current_region_label),
            )

            Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))

            FilledButton(
                text = stringResource(R.string.debug_drawer_override_region),
                modifier = Modifier.fillMaxWidth(),
                onClick = {
                    browserStore.dispatch(
                        SearchAction.SetRegionAction(
                            regionState =
                                RegionState(
                                    home = homeRegion.ifBlank { DEFAULT_REGION },
                                    current = currentRegion.ifBlank { DEFAULT_REGION },
                                ),
                            distribution = null,
                        )
                    )
                },
            )

            if (Config.channel.isNightlyOrDebug) {
                val preferences =
                    LocalContext.current.getSharedPreferences(
                        PREFERENCE_FILE,
                        Context.MODE_PRIVATE,
                    )

                FilledButton(
                    text = stringResource(R.string.debug_drawer_override_home_region_permanently),
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        preferences.edit {
                            putString(
                                PREFERENCE_KEY_HOME_REGION,
                                homeRegion.ifBlank { DEFAULT_REGION },
                            )
                        }
                    },
                )
            }
        }
    }
}

private fun String.validRegionInput(maxLength: Int): String? {
    return if (length <= maxLength && all { it.isLetter() }) {
        uppercase()
    } else {
        null
    }
}

/** Holds user input for overriding home and current regions in the debug UI. */
class RegionToolsViewModel : ViewModel() {
    var homeRegion by mutableStateOf("")
    var currentRegion by mutableStateOf("")
}

@Preview
@Composable
private fun RegionScreenPreview(@PreviewParameter(PreviewThemeProvider::class) theme: Theme) {
    FirefoxTheme(theme) {
        RegionTools(browserStore = BrowserStore())
    }
}
