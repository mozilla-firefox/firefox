/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.nimbus.view

import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.PreviewLightDark
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.base.list.IconListItem
import mozilla.components.compose.base.snackbar.Snackbar
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.experiments.nimbus.Branch
import org.mozilla.fenix.R
import org.mozilla.fenix.theme.FirefoxTheme

internal const val NIMBUS_BRANCH_ITEM_TEST_TAG = "nimbus.branch.item"

/**
 * Screen showing the branches of a Nimbus experiment.
 *
 * @param title The user facing name of the experiment.
 * @param branches List of [Branch]es to display.
 * @param selectedBranch The slug of the [Branch] the user is enrolled in, or an empty string if none.
 * @param snackbarHostState The [SnackbarHostState] used to display snackbars.
 * @param onBranchClick Invoked when the user clicks on a [Branch].
 * @param onNavigateBack Invoked when the user clicks on the back button.
 */
@Composable
fun NimbusBranchesScreen(
    title: String,
    branches: List<Branch>,
    selectedBranch: String,
    snackbarHostState: SnackbarHostState,
    onBranchClick: (Branch) -> Unit,
    onNavigateBack: () -> Unit,
) {
    Scaffold(
        topBar = { NimbusBranchesTopAppBar(title = title, onNavigateBack = onNavigateBack) },
        snackbarHost = { SnackbarHost(hostState = snackbarHostState) { Snackbar(snackbarData = it) } },
        contentWindowInsets = WindowInsets(),
    ) { paddingValues ->
        NimbusBranches(
            branches = branches,
            selectedBranch = selectedBranch,
            onBranchClick = onBranchClick,
            modifier = Modifier.padding(paddingValues),
        )
    }
}

/**
 * List of the branches of a Nimbus experiment.
 *
 * @param branches List of [Branch]es to display.
 * @param selectedBranch The slug of the [Branch] the user is enrolled in, or an empty string if none.
 * @param onBranchClick Invoked when the user clicks on a [Branch].
 * @param modifier [Modifier] to be applied to the list.
 */
@Composable
fun NimbusBranches(
    branches: List<Branch>,
    selectedBranch: String,
    onBranchClick: (Branch) -> Unit,
    modifier: Modifier = Modifier,
) {
    LazyColumn(modifier = modifier.fillMaxSize()) {
        items(branches) { branch ->
            val isSelected = branch.slug == selectedBranch

            IconListItem(
                label = branch.slug,
                modifier =
                    Modifier.testTag(NIMBUS_BRANCH_ITEM_TEST_TAG).semantics(mergeDescendants = true) {
                        selected = isSelected
                    },
                description = branch.slug,
                onClick = { onBranchClick(branch) },
                beforeIconPainter = painterResource(iconsR.drawable.mozac_ic_checkmark_24),
                beforeIconTint = if (isSelected) ListItemDefaults.colors().leadingContentColor else Color.Transparent,
            )
        }
    }
}

@Composable
private fun NimbusBranchesTopAppBar(
    title: String,
    onNavigateBack: () -> Unit,
) {
    TopAppBar(
        title = {
            Text(
                text = title,
                modifier = Modifier.semantics { heading() },
                overflow = TextOverflow.Ellipsis,
                maxLines = 1,
                style = FirefoxTheme.typography.headline5,
            )
        },
        navigationIcon = {
            IconButton(
                onClick = onNavigateBack,
                contentDescription = stringResource(R.string.action_bar_up_description),
            ) {
                Icon(
                    painter = painterResource(iconsR.drawable.mozac_ic_back_24),
                    contentDescription = null,
                )
            }
        },
        windowInsets = WindowInsets(),
    )
}

@Composable
@PreviewLightDark
private fun NimbusBranchesScreenPreview() {
    FirefoxTheme {
        NimbusBranchesScreen(
            title = "An experiment with a very long user facing name that does not fit",
            branches = listOf(Branch(slug = "control", ratio = 1), Branch(slug = "treatment", ratio = 1)),
            selectedBranch = "treatment",
            snackbarHostState = remember { SnackbarHostState() },
            onBranchClick = {},
            onNavigateBack = {},
        )
    }
}
