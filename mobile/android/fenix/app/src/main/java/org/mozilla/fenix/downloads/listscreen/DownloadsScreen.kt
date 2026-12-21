/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.downloads.listscreen

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.PreviewParameter
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import mozilla.components.compose.base.annotation.FlexibleWindowLightDarkPreview
import mozilla.components.compose.base.button.FloatingActionButton
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.base.button.RadioButton
import mozilla.components.compose.base.button.TextButton
import mozilla.components.compose.base.menu.DropdownMenu
import mozilla.components.compose.base.menu.MenuItem
import mozilla.components.compose.base.modifier.safeImePadding
import mozilla.components.compose.base.snackbar.Snackbar
import mozilla.components.compose.base.snackbar.displaySnackbar
import mozilla.components.compose.base.text.Text
import mozilla.components.compose.base.theme.ThemedValue
import mozilla.components.compose.base.theme.ThemedValueProvider
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.fenix.R
import org.mozilla.fenix.compose.list.ExpandableListHeader
import org.mozilla.fenix.downloads.DownloadsScreenTestTag
import org.mozilla.fenix.downloads.listscreen.store.DownloadListItem
import org.mozilla.fenix.downloads.listscreen.store.DownloadUIAction
import org.mozilla.fenix.downloads.listscreen.store.DownloadUIState
import org.mozilla.fenix.downloads.listscreen.store.DownloadUIState.Mode
import org.mozilla.fenix.downloads.listscreen.store.DownloadUIStore
import org.mozilla.fenix.downloads.listscreen.store.FileItem
import org.mozilla.fenix.downloads.listscreen.store.HeaderItem
import org.mozilla.fenix.downloads.listscreen.store.TimeCategory
import org.mozilla.fenix.downloads.listscreen.ui.DownloadSearchField
import org.mozilla.fenix.downloads.listscreen.ui.FileListItem
import org.mozilla.fenix.downloads.listscreen.ui.Filters
import org.mozilla.fenix.downloads.listscreen.ui.ToolbarConfig
import org.mozilla.fenix.theme.FirefoxTheme

/**
 * Downloads screen that displays the list of downloads.
 *
 * @param downloadsStore The [DownloadUIStore] used to manage and access the state of download items.
 * @param onItemClick Callback invoked when a download item is clicked.
 */
@Suppress("LongMethod", "CognitiveComplexMethod")
@Composable
fun DownloadsScreen(
    downloadsStore: DownloadUIStore,
    onItemClick: (FileItem) -> Unit,
) {
    val uiState by downloadsStore.stateFlow.collectAsState()
    val snackbarHostState = remember { SnackbarHostState() }
    val coroutineScope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val context = LocalContext.current
    val toolbarConfig = getToolbarConfig(mode = uiState.mode)

    BackHandler(uiState.isBackHandlerEnabled) {
        if (uiState.mode is Mode.Editing) {
            downloadsStore.dispatch(DownloadUIAction.ExitEditMode)
        } else if (uiState.isSearchFieldVisible) {
            downloadsStore.dispatch(DownloadUIAction.SearchBarDismissRequest)
        }
    }
    val snackbarState = uiState.deletionSnackbarState

    if (snackbarState is DownloadUIState.SnackbarState.UndoDeletion) {
        val items = snackbarState.items

        LaunchedEffect(items) {
            showDeleteSnackbar(
                selectedItems = items,
                coroutineScope = coroutineScope,
                snackbarHostState = snackbarHostState,
                context = context,
                undoAction = {
                    downloadsStore.dispatch(DownloadUIAction.UndoPendingDeletion)
                },
            )
        }
    }

    val dialogState = uiState.dialogState

    if (dialogState is DownloadUIState.DialogState.DeleteConfirmation) {
        val items = dialogState.items
        DeleteConfirmationDialog(
            itemCount = items.size,
            onConfirm = { removeFromDevice ->
                downloadsStore.dispatch(DownloadUIAction.AddPendingDeletionSet(items, removeFromDevice))
            },
            onDismiss = {
                downloadsStore.dispatch(DownloadUIAction.DismissDeleteDialog)
            },
        )
    } else if (dialogState is DownloadUIState.DialogState.MultiSelectDeleteConfirmation) {
        DeleteDownloadFileDialog(
            onConfirmDelete = {
                downloadsStore.dispatch(DownloadUIAction.ConfirmMultiSelectDelete(dialogState.items))
            },
            onCancel = {
                downloadsStore.dispatch(DownloadUIAction.DismissDeleteDialog)
            },
        )
    }

    Scaffold(
        topBar = {
            DownloadsTopAppBar(
                modifier = Modifier.fillMaxWidth(),
                backgroundColor = toolbarConfig.backgroundColor,
                title = {
                    if (uiState.isSearchFieldVisible) {
                        DownloadSearchField(
                            initialText = uiState.searchQuery,
                            onValueChange = {
                                downloadsStore.dispatch(DownloadUIAction.SearchQueryEntered(it))
                            },
                            onSearchDismissRequest = {
                                downloadsStore.dispatch(DownloadUIAction.SearchBarDismissRequest)
                            },
                        )
                    } else {
                        Text(
                            text = toolbarConfig.title,
                            color = toolbarConfig.textColor,
                            style = FirefoxTheme.typography.headline5,
                        )
                    }
                },
                navigationIcon = {
                    if (!uiState.isSearchFieldVisible) {
                        IconButton(
                            onClick = {
                                downloadsStore.dispatch(DownloadUIAction.NavigationIconClicked)
                            },
                            contentDescription = stringResource(R.string.download_navigate_back_description),
                        ) {
                            Icon(
                                painter = painterResource(iconsR.drawable.mozac_ic_back_24),
                                contentDescription = null,
                                tint = toolbarConfig.iconColor,
                            )
                        }
                    }
                },
                actions = {
                    if (uiState.isSettingsIconVisible) {
                        IconButton(
                            onClick = {
                                downloadsStore.dispatch(DownloadUIAction.SettingsIconClicked)
                            },
                            contentDescription = stringResource(R.string.download_navigate_settings_description),
                        ) {
                            Icon(
                                painter = painterResource(iconsR.drawable.mozac_ic_settings_24),
                                contentDescription = null,
                                tint = toolbarConfig.iconColor,
                            )
                        }
                    }
                    if (uiState.mode is Mode.Editing) {
                        ToolbarEditActions(
                            downloadsStore = downloadsStore,
                            toolbarConfig = toolbarConfig,
                            onItemDeleteClick = {
                                downloadsStore.dispatch(
                                    DownloadUIAction.RequestDeleteMultiple(uiState.mode.selectedItems)
                                )
                            },
                        )
                    }
                },
            )
        },
        floatingActionButton = {
            if (uiState.isSearchIconVisible) {
                FloatingActionButton(
                    icon = painterResource(iconsR.drawable.mozac_ic_search_24),
                    contentDescription = stringResource(R.string.download_search_placeholder),
                    onClick = { downloadsStore.dispatch(DownloadUIAction.SearchBarVisibilityRequest) },
                )
            }
        },
        snackbarHost = {
            SnackbarHost(
                hostState = snackbarHostState,
                modifier = Modifier.safeImePadding(),
            ) {
                Snackbar(snackbarData = it)
            }
        },
    ) { paddingValues ->
        DownloadsScreenContent(
            uiState = uiState,
            paddingValues = paddingValues,
            listState = listState,
            onContentTypeSelected = {
                downloadsStore.dispatch(DownloadUIAction.ContentTypeSelected(it))
                coroutineScope.launch {
                    listState.scrollToItem(0)
                }
            },
            onItemClick = onItemClick,
            onSelectionChange = { item, isSelected ->
                if (isSelected) {
                    downloadsStore.dispatch(DownloadUIAction.AddItemForRemoval(item))
                } else {
                    downloadsStore.dispatch(DownloadUIAction.RemoveItemForRemoval(item))
                }
            },
            onPauseClick = {
                downloadsStore.dispatch(DownloadUIAction.PauseDownload(downloadId = it))
            },
            onResumeClick = {
                downloadsStore.dispatch(DownloadUIAction.ResumeDownload(downloadId = it))
            },
            onRetryClick = {
                downloadsStore.dispatch(DownloadUIAction.RetryDownload(downloadId = it))
            },
            onDeleteClick = { item, isSwipe ->
                downloadsStore.dispatch(DownloadUIAction.RequestDelete(item, isSwipe))
            },
            onShareUrlClick = { downloadsStore.dispatch(DownloadUIAction.ShareUrlClicked(it.url)) },
            onShareFileClick = {
                downloadsStore.dispatch(
                    DownloadUIAction.ShareFileClicked(
                        directoryPath = it.directoryPath,
                        fileName = it.fileName,
                        contentType = it.contentType,
                    )
                )
            },
            onRenameFileClick = { downloadsStore.dispatch(DownloadUIAction.RenameFileClicked(it)) },
            onRenameFileConfirmed = { item: FileItem, newName: String ->
                downloadsStore.dispatch(DownloadUIAction.RenameFileConfirmed(item = item, newName = newName))
            },
            onRenameFileDismissed = { downloadsStore.dispatch(DownloadUIAction.RenameFileDismissed) },
            onRenameFileFailureDismissed = { downloadsStore.dispatch(DownloadUIAction.RenameFileFailureDismissed) },
            onFileExtensionChangedByUser = { item: FileItem, newName: String ->
                downloadsStore.dispatch(DownloadUIAction.FileExtensionChangedByUser(item = item, newName = newName))
            },
            onCloseChangeFileExtensionDialog = {
                downloadsStore.dispatch(DownloadUIAction.CloseChangeFileExtensionDialog)
            },
        )
    }
}

@Composable
private fun ToolbarEditActions(
    downloadsStore: DownloadUIStore,
    toolbarConfig: ToolbarConfig,
    onItemDeleteClick: () -> Unit,
) {
    // IconButton and DropdownMenu in a common parent so the menu position is calculated correctly.
    Row {
        var showMenu by remember { mutableStateOf(false) }

        IconButton(
            onClick = { showMenu = true },
            contentDescription = stringResource(R.string.content_description_menu),
        ) {
            Icon(
                painter = painterResource(iconsR.drawable.mozac_ic_more_vertical_round_24),
                contentDescription = null,
                tint = toolbarConfig.iconColor,
            )
        }

        DropdownMenu(
            expanded = showMenu,
            menuItems =
                listOf(
                    MenuItem.TextItem(
                        text = Text.Resource(R.string.download_select_all_items),
                        level = MenuItem.FixedItem.Level.Default,
                        onClick = { downloadsStore.dispatch(DownloadUIAction.AddAllItemsForRemoval) },
                    ),
                    MenuItem.TextItem(
                        text = Text.Resource(R.string.download_delete_item),
                        level = MenuItem.FixedItem.Level.Critical,
                        onClick = onItemDeleteClick,
                    ),
                ),
            onDismissRequest = { showMenu = false },
        )
    }
}

/**
 * Content of the screen below the toolbar.
 *
 * @param uiState The UI state of the screen.
 * @param paddingValues The padding values of the screen.
 * @param listState The state controlling and observing the scroll position of the downloads list.
 * @param onContentTypeSelected Callback invoked when a content type filter is selected.
 * @param onItemClick Invoked when a download item is clicked.
 * @param onSelectionChange Invoked when selection state of an item changed.
 * @param onPauseClick Invoked when the pause icon button is clicked.
 * @param onResumeClick Invoked when the resume icon button is clicked.
 * @param onRetryClick Invoked when the retry icon button is clicked.
 * @param onDeleteClick Invoked when delete icon button is clicked.
 * @param onShareUrlClick Invoked when share url button is clicked.
 * @param onShareFileClick Invoked when share file button is clicked.
 * @param onRenameFileClick Invoked when rename file button is clicked.
 * @param onRenameFileConfirmed Invoked when rename file dialog is confirmed.
 * @param onRenameFileDismissed Invoked when rename file dialog is dismissed.
 * @param onRenameFileFailureDismissed Invoked when rename file failure dialog is dismissed.
 * @param onFileExtensionChangedByUser Callback invoked when the user changes the file extension during renaming.
 * @param onCloseChangeFileExtensionDialog Callback invoked when the file extension change dialog is closed.
 */
@SuppressWarnings("LongParameterList")
@Composable
private fun DownloadsScreenContent(
    uiState: DownloadUIState,
    paddingValues: PaddingValues,
    listState: LazyListState,
    onContentTypeSelected: (FileItem.ContentTypeFilter) -> Unit,
    onItemClick: (FileItem) -> Unit,
    onSelectionChange: (FileItem, Boolean) -> Unit,
    onPauseClick: (id: String) -> Unit,
    onResumeClick: (id: String) -> Unit,
    onRetryClick: (id: String) -> Unit,
    onDeleteClick: (FileItem, Boolean) -> Unit,
    onShareUrlClick: (FileItem) -> Unit,
    onShareFileClick: (FileItem) -> Unit,
    onRenameFileClick: (FileItem) -> Unit,
    onRenameFileConfirmed: (FileItem, String) -> Unit,
    onRenameFileDismissed: () -> Unit,
    onRenameFileFailureDismissed: () -> Unit,
    onFileExtensionChangedByUser: (FileItem, String) -> Unit,
    onCloseChangeFileExtensionDialog: () -> Unit,
) {
    Column(
        modifier = Modifier.padding(paddingValues).safeImePadding(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (uiState.filtersToDisplay.isNotEmpty()) {
            Filters(
                selectedContentTypeFilter = uiState.selectedContentTypeFilter,
                contentTypeFilters = uiState.filtersToDisplay,
                modifier =
                    Modifier.width(FirefoxTheme.layout.size.containerMaxWidth)
                        .padding(vertical = FirefoxTheme.layout.space.static200),
                onContentTypeSelected = onContentTypeSelected,
            )
        }

        DownloadRenameFlow(
            fileToRename = uiState.fileToRename,
            renameFileError = uiState.renameFileError,
            isChangeFileExtensionDialogVisible = uiState.isChangeFileExtensionDialogVisible,
            onRenameFileConfirmed = onRenameFileConfirmed,
            onRenameFileDismissed = onRenameFileDismissed,
            onRenameFileFailureDismissed = onRenameFileFailureDismissed,
            onFileExtensionChangedByUser = onFileExtensionChangedByUser,
            onCloseChangeFileExtensionDialog = onCloseChangeFileExtensionDialog,
        )

        when (uiState.itemsState) {
            is DownloadUIState.ItemsState.NoItems -> EmptyState(modifier = Modifier.fillMaxSize())
            is DownloadUIState.ItemsState.NoSearchResults -> NoSearchResults(modifier = Modifier.fillMaxSize())

            is DownloadUIState.ItemsState.Items ->
                DownloadsContent(
                    items = uiState.itemsState.items,
                    mode = uiState.mode,
                    listState = listState,
                    onDeleteClick = onDeleteClick,
                    onClick = onItemClick,
                    onSelectionChange = onSelectionChange,
                    onPauseClick = onPauseClick,
                    onResumeClick = onResumeClick,
                    onRetryClick = onRetryClick,
                    onShareUrlClick = onShareUrlClick,
                    onShareFileClick = onShareFileClick,
                    onRenameFileClick = onRenameFileClick,
                    modifier = Modifier.fillMaxSize(),
                )
        }
    }
}

@Composable
@Suppress("LongParameterList", "CognitiveComplexMethod")
private fun DownloadsContent(
    items: List<DownloadListItem>,
    mode: Mode,
    listState: LazyListState,
    onDeleteClick: (FileItem, Boolean) -> Unit,
    modifier: Modifier = Modifier,
    onClick: (FileItem) -> Unit,
    onSelectionChange: (FileItem, Boolean) -> Unit,
    onPauseClick: (id: String) -> Unit,
    onResumeClick: (id: String) -> Unit,
    onRetryClick: (id: String) -> Unit,
    onShareUrlClick: (FileItem) -> Unit,
    onShareFileClick: (FileItem) -> Unit,
    onRenameFileClick: (FileItem) -> Unit,
) {
    val haptics = LocalHapticFeedback.current

    LazyColumn(
        state = listState,
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        itemsIndexed(
            items = items,
            contentType = { _, item -> item::class },
            key = { _, item ->
                when (item) {
                    is HeaderItem -> item.timeCategory
                    is FileItem -> item.id
                }
            },
        ) { index, listItem ->
            when (listItem) {
                is HeaderItem -> {
                    HeaderListItem(
                        headerItem = listItem,
                        modifier = Modifier.animateItem().width(FirefoxTheme.layout.size.containerMaxWidth),
                    )
                }

                is FileItem -> {
                    val isCompleted = listItem.status is FileItem.Status.Completed
                    FileListItem(
                        fileItem = listItem,
                        isSelected = listItem in mode.selectedItems,
                        areAfterListItemIconsVisible = mode is Mode.Normal || !isCompleted,
                        swipingEnabled = mode is Mode.Normal,
                        onPauseClick = onPauseClick,
                        onDeleteClick = onDeleteClick,
                        onResumeClick = onResumeClick,
                        onRetryClick = onRetryClick,
                        onShareUrlClick = onShareUrlClick,
                        onShareFileClick = onShareFileClick,
                        onRenameFileClick = onRenameFileClick,
                        onClick = {
                                if (mode is Mode.Normal) {
                                    onClick(listItem)
                                } else {
                                    onSelectionChange(listItem, listItem !in mode.selectedItems)
                                }
                            }
                                .takeIf { isCompleted },
                        onLongClick = {
                                haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                onSelectionChange(listItem, true)
                            }
                                .takeIf { isCompleted && mode is Mode.Normal },
                        modifier =
                            Modifier.animateItem()
                                .width(FirefoxTheme.layout.size.containerMaxWidth)
                                .testTag("${DownloadsListTestTag.DOWNLOADS_LIST_ITEM}.${listItem.fileName}"),
                    )

                    if (index == items.lastIndex || items[index + 1] is HeaderItem) {
                        Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))
                    }
                }
            }
        }
    }
}

@Composable
private fun HeaderListItem(
    headerItem: HeaderItem,
    modifier: Modifier = Modifier,
) {
    Box(modifier = modifier) {
        ExpandableListHeader(headerText = stringResource(id = headerItem.timeCategory.stringRes))
    }
}

@Composable
private fun NoSearchResults(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier,
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = stringResource(id = R.string.download_search_no_results_found),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = FirefoxTheme.typography.body2,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun EmptyState(modifier: Modifier = Modifier) {
    Column(
        modifier = modifier.padding(all = FirefoxTheme.layout.space.static200),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Image(
            painter = painterResource(R.drawable.illustration_fox_box_inside_light),
            contentDescription = null,
        )

        Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static200))

        Text(
            text = stringResource(id = R.string.download_empty_message_2),
            color = MaterialTheme.colorScheme.onSurface,
            style = FirefoxTheme.typography.headline6,
            textAlign = TextAlign.Center,
        )

        Spacer(modifier = Modifier.height(FirefoxTheme.layout.space.static100))

        Text(
            text = stringResource(id = R.string.download_empty_description),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = FirefoxTheme.typography.body2,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
@ReadOnlyComposable
private fun getToolbarConfig(mode: Mode): ToolbarConfig {
    return when (mode) {
        is Mode.Editing ->
            ToolbarConfig(
                title =
                    stringResource(
                        R.string.download_multi_select_title,
                        mode.selectedItems.size,
                    ),
                backgroundColor = MaterialTheme.colorScheme.primary,
                textColor = MaterialTheme.colorScheme.onPrimary,
                iconColor = MaterialTheme.colorScheme.onPrimary,
            )

        is Mode.Normal ->
            ToolbarConfig(
                title = stringResource(R.string.library_downloads),
                backgroundColor = MaterialTheme.colorScheme.surface,
                textColor = MaterialTheme.colorScheme.onSurface,
                iconColor = MaterialTheme.colorScheme.onSurface,
            )
    }
}

@Composable
private fun DeleteConfirmationDialog(
    itemCount: Int,
    onConfirm: (removeFromDevice: Boolean) -> Unit,
    onDismiss: () -> Unit,
) {
    var deleteFromDevice by remember { mutableStateOf(true) }

    AlertDialog(
        onDismissRequest = onDismiss,
        icon = {
            Icon(
                painter = painterResource(iconsR.drawable.mozac_ic_delete_24),
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
            )
        },
        title = {
            Text(
                text = pluralStringResource(R.plurals.downloads_delete_dialog_title, itemCount, itemCount),
                modifier = Modifier.fillMaxWidth(),
                textAlign = TextAlign.Center,
            )
        },
        text = {
            Column {
                DeleteOptionRow(
                    selected = deleteFromDevice,
                    onClick = { deleteFromDevice = true },
                    title = stringResource(R.string.download_delete_dialog_from_device),
                )

                DeleteOptionRow(
                    selected = !deleteFromDevice,
                    onClick = { deleteFromDevice = false },
                    title = stringResource(R.string.download_delete_dialog_from_history),
                )
            }
        },
        confirmButton = {
            TextButton(
                text = stringResource(R.string.download_delete_dialog_confirm),
                onClick = { onConfirm(deleteFromDevice) },
                modifier = Modifier.testTag(DownloadsScreenTestTag.DELETE_DIALOG_CONFIRM_BUTTON),
            )
        },
        dismissButton = {
            TextButton(
                text = stringResource(R.string.download_delete_dialog_cancel),
                onClick = onDismiss,
                modifier = Modifier.testTag(DownloadsScreenTestTag.DELETE_DIALOG_CANCEL_BUTTON),
            )
        },
    )
}

@Composable
private fun DeleteOptionRow(
    selected: Boolean,
    onClick: () -> Unit,
    title: String,
) {
    Row(
        modifier =
            Modifier.fillMaxWidth()
                .selectable(
                    selected = selected,
                    onClick = onClick,
                    role = Role.RadioButton,
                )
                .padding(vertical = FirefoxTheme.layout.space.static150),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RadioButton(
            selected = selected,
            onClick = onClick,
        )
        Spacer(modifier = Modifier.width(FirefoxTheme.layout.space.static200))
        Column {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }
    }
}

private fun showDeleteSnackbar(
    selectedItems: Set<FileItem>,
    coroutineScope: CoroutineScope,
    snackbarHostState: SnackbarHostState,
    context: Context,
    undoAction: () -> Unit,
) {
    coroutineScope.launch {
        snackbarHostState.displaySnackbar(
            message = getDeleteSnackBarMessage(selectedItems, context),
            actionLabel = context.getString(R.string.download_undo_delete_snackbar_action),
            onActionPerformed = { undoAction.invoke() },
        )
    }
}

private fun getDeleteSnackBarMessage(fileItems: Set<FileItem>, context: Context): String {
    return if (fileItems.size > 1) {
        context.getString(R.string.download_delete_multiple_items_snackbar_2, fileItems.size)
    } else {
        context.getString(
            R.string.download_delete_single_item_snackbar_2,
            fileItems.first().fileName,
        )
    }
}

private class DownloadsScreenPreviewModelParameterProvider :
    ThemedValueProvider<DownloadUIState>(
        sequenceOf(
            DownloadUIState.INITIAL,
            DownloadUIState(
                items =
                    listOf(
                        FileItem(
                            id = "1",
                            fileName = "File 1",
                            url = "https://example.com/file1",
                            description = "1.2 MB • example.com",
                            directoryPath = "/storage/emulated/0/Download",
                            displayedShortUrl = "example.com",
                            contentType = "application/pdf",
                            status = FileItem.Status.Completed,
                            filePath = "/path/to/file1",
                            timeCategory = TimeCategory.TODAY,
                        ),
                        FileItem(
                            id = "2",
                            fileName = "File 2",
                            url = "https://example.com/file2",
                            description = "2.3 MB • example.com",
                            directoryPath = "/storage/emulated/0/Download",
                            displayedShortUrl = "example.com",
                            contentType = "image/png",
                            status = FileItem.Status.Completed,
                            filePath = "/path/to/file2",
                            timeCategory = TimeCategory.TODAY,
                        ),
                        FileItem(
                            id = "3",
                            fileName = "File 3",
                            url = "https://example.com/file3",
                            description = "3.4 MB • example.com",
                            directoryPath = "/storage/emulated/0/Download",
                            displayedShortUrl = "example.com",
                            contentType = "application/zip",
                            status = FileItem.Status.Completed,
                            filePath = "/path/to/file3",
                            timeCategory = TimeCategory.OLDER,
                        ),
                        FileItem(
                            id = "4",
                            fileName = "File 4",
                            url = "https://example.com/file4",
                            description = "5 MB / 10 MB • in 5s",
                            directoryPath = "/storage/emulated/0/Download",
                            displayedShortUrl = "example.com",
                            contentType = "application/zip",
                            status = FileItem.Status.Downloading(progress = 0.5f),
                            filePath = "/path/to/file4",
                            timeCategory = TimeCategory.IN_PROGRESS,
                        ),
                        FileItem(
                            id = "5",
                            fileName = "File 5",
                            url = "https://example.com/file5",
                            description = "5 MB / 10 MB • pending",
                            directoryPath = "/storage/emulated/0/Download",
                            displayedShortUrl = "example.com",
                            contentType = "application/zip",
                            status = FileItem.Status.Downloading(progress = 0.5f),
                            filePath = "/path/to/file5",
                            timeCategory = TimeCategory.IN_PROGRESS,
                        ),
                        FileItem(
                            id = "6",
                            fileName = "File 6",
                            url = "https://example.com/file6",
                            description = "5 MB / 10 MB • paused",
                            directoryPath = "/storage/emulated/0/Download",
                            displayedShortUrl = "example.com",
                            contentType = "application/zip",
                            status = FileItem.Status.Paused(progress = 0.5f),
                            filePath = "/path/to/file6",
                            timeCategory = TimeCategory.IN_PROGRESS,
                        ),
                        FileItem(
                            id = "7",
                            fileName = "File 7",
                            url = "https://example.com/file7",
                            description = "Preparing download…",
                            directoryPath = "/storage/emulated/0/Download",
                            displayedShortUrl = "example.com",
                            contentType = "application/zip",
                            status = FileItem.Status.Initiated,
                            filePath = "/path/to/file7",
                            timeCategory = TimeCategory.IN_PROGRESS,
                        ),
                        FileItem(
                            id = "8",
                            fileName = "File 8",
                            url = "https://example.com/file8",
                            description = "Download Failed",
                            directoryPath = "/storage/emulated/0/Download",
                            displayedShortUrl = "example.com",
                            contentType = "application/zip",
                            status = FileItem.Status.Failed,
                            filePath = "/path/to/file8",
                            timeCategory = TimeCategory.IN_PROGRESS,
                        ),
                    ),
                mode = Mode.Normal,
                pendingDeletionIds = emptySet(),
                userSelectedContentTypeFilter = FileItem.ContentTypeFilter.All,
            ),
            DownloadUIState(
                items =
                    List(size = 20) { index ->
                        FileItem(
                            id = "$index",
                            fileName = "File $index",
                            url = "https://example.com/file$index",
                            description = "1.2 MB • example.com",
                            directoryPath = "/storage/emulated/0/Download",
                            displayedShortUrl = "example.com",
                            contentType = "application/zip",
                            status = FileItem.Status.Completed,
                            filePath = "/path/to/file1",
                            timeCategory = TimeCategory.TODAY,
                        )
                    },
                mode = Mode.Normal,
                pendingDeletionIds = emptySet(),
                userSelectedContentTypeFilter = FileItem.ContentTypeFilter.All,
            ),
        )
    )

@Composable
@FlexibleWindowLightDarkPreview
private fun DownloadsScreenPreviews(
    @PreviewParameter(DownloadsScreenPreviewModelParameterProvider::class) state: ThemedValue<DownloadUIState>
) {
    val downloadsStore = remember { DownloadUIStore(initialState = state.value) }
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    FirefoxTheme(state.theme) {
        Box {
            DownloadsScreen(
                downloadsStore = downloadsStore,
                onItemClick = {
                    scope.launch {
                        snackbarHostState.displaySnackbar(message = "Item ${it.fileName} clicked")
                    }
                },
            )
            SnackbarHost(hostState = snackbarHostState) {
                Snackbar(snackbarData = it)
            }
        }
    }
}
