/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.logins.ui

import androidx.annotation.StringRes
import mozilla.components.lib.state.State
import org.mozilla.fenix.R

/**
 * Represents the state of the Logins list screen and its various subscreens.
 *
 * @property loginItems Login items to be displayed in the current list screen.
 * @property searchText The text to filter login items.
 * @property sortOrder The order to display the login items.
 * @property importPasswordsMenuShown Whether the import passwords menu is shown.
 * @property showPasswordsImport Whether the import passwords UI should be shown.
 * @property loginsListState State representing the list login subscreen, if visible.
 * @property loginsAddLoginState State representing the add login subscreen, if visible.
 * @property loginsEditLoginState State representing the edit login subscreen, if visible.
 * @property loginsLoginDetailState State representing the login detail subscreen, if visible.
 * @property loginDeletionDialogState State representing the deletion state.
 * @property loginsImportState State representing the process of importing logins from a file.
 * @property loginsSnackbarState State representing the login screen snackbar status.
 * @property newLoginState State representing the new login to be added state.
 * @property updateLoginState State representing the new login to be edited state.
 * @property isPerDeviceSyncCopyEnabled Whether the deletion dialog explains that deleting a password also removes it
 *   from all synced devices.
 */
internal data class LoginsState(
    val loginItems: List<LoginItem>,
    val searchText: String?,
    val sortOrder: LoginsSortOrder,
    val importPasswordsMenuShown: Boolean,
    val showPasswordsImport: Boolean,
    val loginsListState: LoginsListState?,
    val loginsAddLoginState: LoginsAddLoginState?,
    val loginsEditLoginState: LoginsEditLoginState?,
    val loginsLoginDetailState: LoginsLoginDetailState?,
    val loginDeletionDialogState: LoginDeletionDialogState,
    val loginsImportState: LoginsImportState,
    val loginsSnackbarState: LoginsSnackbarState,
    val newLoginState: NewLoginState?,
    val updateLoginState: UpdateLoginState?,
    val isPerDeviceSyncCopyEnabled: Boolean = false,
) : State {
    companion object {
        val default: LoginsState =
            LoginsState(
                loginItems = listOf(),
                searchText = null,
                sortOrder = LoginsSortOrder.default,
                importPasswordsMenuShown = false,
                showPasswordsImport = true,
                loginsListState = null,
                loginsAddLoginState = null,
                loginsEditLoginState = null,
                loginsLoginDetailState = null,
                loginDeletionDialogState = LoginDeletionDialogState.None,
                loginsImportState = LoginsImportState.Idle,
                loginsSnackbarState = LoginsSnackbarState.None,
                newLoginState = NewLoginState.None,
                updateLoginState = UpdateLoginState.None,
            )
    }
}

internal sealed class NewLoginState {
    data object None : NewLoginState()

    data object Duplicate : NewLoginState()
}

internal sealed class UpdateLoginState {
    data object None : UpdateLoginState()

    data object Duplicate : UpdateLoginState()
}

internal sealed class LoginDeletionDialogState {
    data object None : LoginDeletionDialogState()

    data class Presenting(val guidToDelete: String) : LoginDeletionDialogState()
}

internal data class LoginsListState(val logins: List<LoginItem>)

internal data class LoginsEditLoginState(
    val login: LoginItem,
    val newUsername: String,
    val newPassword: String,
    val isPasswordVisible: Boolean,
)

internal data class LoginsAddLoginState(
    val host: String?,
    val username: String?,
    val password: String?,
)

internal data class LoginsLoginDetailState(val login: LoginItem)

/** Represents the order of the Logins list items. */
sealed class LoginsSortOrder {
    abstract val asString: String
    abstract val comparator: Comparator<LoginItem>

    /** Represents the ordering of the logins list when sorted alphabetically. */
    data object Alphabetical : LoginsSortOrder() {
        override val asString: String
            get() = "alphabetical"

        override val comparator: Comparator<LoginItem>
            get() = compareBy { it.url }
    }

    /** Represents the ordering of the logins list when sorted by the last used date. */
    data object LastUsed : LoginsSortOrder() {
        override val asString: String
            get() = "last-used"

        override val comparator: Comparator<LoginItem>
            get() = compareByDescending { it.timeLastUsed }
    }

    /** Represents the [LoginsSortOrder] object. */
    companion object {
        val default: LoginsSortOrder
            get() = Alphabetical

        /** Converts a string into a [LoginsSortOrder] object. */
        fun fromString(value: String, default: LoginsSortOrder = Alphabetical): LoginsSortOrder {
            return when (value) {
                "alphabetical" -> Alphabetical
                "last-used" -> LastUsed
                else -> default
            }
        }
    }

    internal fun LoginsState.isGuidToDelete(guid: String): Boolean =
        when (loginDeletionDialogState) {
            is LoginDeletionDialogState.Presenting -> loginDeletionDialogState.guidToDelete == guid
            else -> false
        }
}

/**
 * Login screen snackbar state
 *
 * @property messageResId String resource of the snackbar message, or null if no snackbar should be shown.
 */
internal sealed class LoginsSnackbarState(@get:StringRes open val messageResId: Int? = null) {

    /** No snackbar */
    data object None : LoginsSnackbarState()

    /** Import finished successfully */
    data class ImportSucceeded(
        @get:StringRes override val messageResId: Int = R.string.passwords_import_snackbar_success
    ) : LoginsSnackbarState()

    /** Import finished with an error */
    data class ImportFailed(@get:StringRes override val messageResId: Int) : LoginsSnackbarState()
}

/** Represents the state of importing logins from a file */
internal sealed class LoginsImportState {
    /** No import in progress */
    data object Idle : LoginsImportState()

    /** The user is about to navigate away into a file picker app */
    data object OpeningFilePicker : LoginsImportState()

    /** Import has started */
    data object ImportStarted : LoginsImportState()

    /** Successfully imported data */
    data object ImportSuccess : LoginsImportState()

    /** Failed to import the data. An error has occurred */
    data object ImportFailed : LoginsImportState()

    /** User has left the file picker without selecting a file for import */
    data object ImportCancelled : LoginsImportState()
}
