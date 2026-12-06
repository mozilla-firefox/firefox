/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.browser.engine.gecko.webextension

import mozilla.components.concept.engine.webextension.WebExtensionException
import mozilla.components.concept.engine.webextension.WebExtensionInstallException
import org.mozilla.geckoview.WebExtension.InstallException
import org.mozilla.geckoview.WebExtension.InstallException.ErrorCodes.ERROR_ADMIN_INSTALL_ONLY
import org.mozilla.geckoview.WebExtension.InstallException.ErrorCodes.ERROR_BLOCKLISTED
import org.mozilla.geckoview.WebExtension.InstallException.ErrorCodes.ERROR_CORRUPT_FILE
import org.mozilla.geckoview.WebExtension.InstallException.ErrorCodes.ERROR_INCOMPATIBLE
import org.mozilla.geckoview.WebExtension.InstallException.ErrorCodes.ERROR_INCORRECT_HASH
import org.mozilla.geckoview.WebExtension.InstallException.ErrorCodes.ERROR_NETWORK_FAILURE
import org.mozilla.geckoview.WebExtension.InstallException.ErrorCodes.ERROR_POSTPONED
import org.mozilla.geckoview.WebExtension.InstallException.ErrorCodes.ERROR_SIGNEDSTATE_REQUIRED
import org.mozilla.geckoview.WebExtension.InstallException.ErrorCodes.ERROR_SOFT_BLOCKED
import org.mozilla.geckoview.WebExtension.InstallException.ErrorCodes.ERROR_UNSUPPORTED_ADDON_TYPE
import org.mozilla.geckoview.WebExtension.InstallException.ErrorCodes.ERROR_USER_CANCELED

/**
 * An unexpected gecko exception that occurs when trying to perform an action on the extension like (but not
 * exclusively) installing/uninstalling, removing or updating..
 */
class GeckoWebExtensionException(throwable: Throwable) : WebExtensionException(throwable) {
    override val isRecoverable: Boolean = throwable is InstallException && throwable.code == ERROR_USER_CANCELED

    companion object {
        internal fun createWebExtensionException(throwable: Throwable): WebExtensionException {
            if (throwable is InstallException) {
                return when (throwable.code) {
                    ERROR_USER_CANCELED ->
                        WebExtensionInstallException.UserCancelled(
                            extensionName = throwable.extensionName,
                            throwable,
                        )

                    ERROR_BLOCKLISTED ->
                        WebExtensionInstallException.Blocklisted(
                            extensionId = throwable.extensionId,
                            extensionName = throwable.extensionName,
                            extensionVersion = throwable.extensionVersion,
                            throwable,
                        )

                    ERROR_CORRUPT_FILE -> WebExtensionInstallException.CorruptFile(throwable = throwable)

                    ERROR_NETWORK_FAILURE -> WebExtensionInstallException.NetworkFailure(throwable = throwable)

                    ERROR_SIGNEDSTATE_REQUIRED -> WebExtensionInstallException.NotSigned(throwable = throwable)

                    ERROR_INCOMPATIBLE ->
                        WebExtensionInstallException.Incompatible(
                            extensionName = throwable.extensionName,
                            throwable,
                        )

                    ERROR_UNSUPPORTED_ADDON_TYPE ->
                        WebExtensionInstallException.UnsupportedAddonType(
                            extensionName = throwable.extensionName,
                            throwable,
                        )

                    ERROR_ADMIN_INSTALL_ONLY ->
                        WebExtensionInstallException.AdminInstallOnly(
                            extensionName = throwable.extensionName,
                            throwable,
                        )

                    ERROR_SOFT_BLOCKED ->
                        WebExtensionInstallException.SoftBlocked(
                            extensionId = throwable.extensionId,
                            extensionName = throwable.extensionName,
                            extensionVersion = throwable.extensionVersion,
                            throwable,
                        )

                    else ->
                        WebExtensionInstallException.Unknown(
                            extensionName = throwable.extensionName,
                            throwable,
                        )
                }
            }

            return GeckoWebExtensionException(throwable)
        }

        /** Describes why an extension update failed, for developers inspecting the outcome of an update. */
        internal fun describeUpdateError(throwable: Throwable): String {
            if (throwable !is InstallException) {
                return throwable.toString()
            }
            // These errors are displayed in "Updater Information", an obscure hidden view to help browser developers
            // (and maybe extension developers). The human-readable strings are more clear than internal error codes,
            // but not localized due to their obscure usage. If localization is ever desired, see these for reference:
            // https://searchfox.org/firefox-main/rev/3b9fb2f9da7aca14f092375a815b3194d58f7607/browser/locales/en-US/browser/addonNotifications.ftl#119-142
            val description =
                when (throwable.code) {
                    ERROR_NETWORK_FAILURE -> "The download failed due to network problems"
                    ERROR_INCORRECT_HASH -> "The downloaded file did not match the hash from the update manifest"
                    ERROR_CORRUPT_FILE -> "The downloaded file is invalid (unreadable, invalid manifest or signature)"
                    ERROR_SIGNEDSTATE_REQUIRED -> "The new version is not signed"
                    ERROR_BLOCKLISTED -> "The new version is blocked"
                    ERROR_SOFT_BLOCKED -> "The new version is soft-blocked"
                    ERROR_INCOMPATIBLE -> "The new version is incompatible with this app version"
                    ERROR_USER_CANCELED -> "The update was cancelled by the user"
                    ERROR_POSTPONED -> "The extension postponed the update until it reloads or the app restarts"
                    // Uncommon codes such as ERROR_FILE_ACCESS, ERROR_INCORRECT_ID and ERROR_UNEXPECTED_ADDON_VERSION
                    // are not described, the code itself is enough to look them up.
                    else -> null
                }
            val version = throwable.extensionVersion?.let { "version $it, " }.orEmpty()
            val details = "$version$throwable"
            return description?.let { "$it ($details)" } ?: details
        }
    }
}
