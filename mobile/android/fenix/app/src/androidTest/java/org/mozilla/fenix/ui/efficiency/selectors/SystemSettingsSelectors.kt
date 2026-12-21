/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.selectors

import org.mozilla.fenix.ui.efficiency.helpers.PageReadinessProfiles
import org.mozilla.fenix.ui.efficiency.helpers.Selector
import org.mozilla.fenix.ui.efficiency.helpers.SelectorContainer
import org.mozilla.fenix.ui.efficiency.helpers.SelectorStrategy

object SystemSettingsSelectors : SelectorContainer {

    // Will need support for querying multiple values eg: res id and description (itemWithResIdAndDescription)
    val PRIVATE_BROWSING_SYSTEM_SETTINGS_NOTIFICATIONS_TOGGLE =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR_WITH_DESCRIPTION_CONTAINS,
            value = "Private browsing session",
            description = "Private browsing system settings notifications toggle",
            readiness = PageReadinessProfiles.IDENTITY_ANCHOR,
        )

    // Android's permission dialog. Package-qualified raw res-ids: these belong to the permission controller,
    // not to Fenix, so they must not be prefixed with the app's package. UiObject2 rather than UiObject: a
    // UiObject click goes through clickAndSync, which intermittently reported this dismissal as failed.
    val PERMISSION_DENY_BUTTON =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR2_BY_RAW_RES,
            value = "com.android.permissioncontroller:id/permission_deny_button",
            description = "System permission Deny button",
        )

    // The dialog container itself, so a caller can tell whether ANOTHER permission request is still
    // queued. A single request can fan out into several consecutive dialogs (a bare <input type="file">
    // asks for audio, then music-and-audio), and there is no other signal that the chain is drained.
    val PERMISSION_GRANT_DIALOG =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR2_BY_RAW_RES,
            value = "com.android.permissioncontroller:id/grant_dialog",
            description = "System permission grant dialog",
        )

    val PERMISSION_DENY_AND_DONT_ASK_AGAIN_BUTTON =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR2_BY_RAW_RES,
            value = "com.android.permissioncontroller:id/permission_deny_and_dont_ask_again_button",
            description = "System permission Deny and don't ask again button",
        )

    // A row in Gecko's file chooser, addressed by the label the device actually shows for it.
    //
    // Parametrised rather than fixed to "Files": which content picker the chooser offers varies by OS release
    // (API 37 shows "Files"/documentsui, API 34 shows "Media"/photo picker and no "Files" row at all), so the
    // caller resolves the label from the device via SystemPickerCapabilities and passes it in. Text rather than
    // res-id because every chooser row shares one id, so the label is the only thing distinguishing them.
    //
    // UiObject2 rather than UiObject: tapping this row opens a content picker -- a new window -- and a UiObject
    // click goes through clickAndSync, which reports failure when no window update lands inside its budget, so
    // a slow-but-successful open is indistinguishable from a missed tap. UiObject2.click() just injects the
    // gesture; openResolvedContentPicker's own foreground poll does the waiting.
    @Suppress("ktlint:standard:function-naming", "FunctionName")
    fun FILE_CHOOSER_OPTION(label: String = "") =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR2_BY_TEXT,
            value = label,
            description = "System file chooser '$label' option",
        )

    // The App info screen's "Permissions" row, and then a named permission on the app-permissions list.
    // Text matches, as the legacy robot does: these screens are rendered by the Settings app on some builds
    // and by the permission controller on others, so a res-id would not be portable across either.
    val APP_INFO_PERMISSIONS_ROW =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT_CONTAINS,
            value = "Permissions",
            description = "App info Permissions row",
        )

    @Suppress("ktlint:standard:function-naming", "FunctionName")
    fun APP_PERMISSION_ROW(permissionName: String = "") =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT_CONTAINS,
            value = permissionName,
            description = "'$permissionName' app permission row",
        )

    // "Allow" is a CONTAINS match, matching the legacy robot: on newer Android the camera permission screen
    // offers "Allow only while using the app" rather than a bare "Allow".
    val APP_PERMISSION_ALLOW_OPTION =
        Selector(
            strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT_CONTAINS,
            value = "Allow",
            description = "App permission Allow option",
        )
}
