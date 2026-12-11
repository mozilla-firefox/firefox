/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.fxa

import mozilla.appservices.fxaclient.AccessTokenInfo
import mozilla.appservices.fxaclient.AccountEvent
import mozilla.appservices.fxaclient.AttachedClient
import mozilla.appservices.fxaclient.Device
import mozilla.appservices.fxaclient.DeviceCapability as RustDeviceCapability
import mozilla.appservices.fxaclient.DevicePushSubscription as RustDevicePushSubscription
import mozilla.appservices.fxaclient.IncomingDeviceCommand
import mozilla.appservices.fxaclient.Profile
import mozilla.appservices.fxaclient.ScopedKey
import mozilla.appservices.fxaclient.TabHistoryEntry
import mozilla.appservices.sync15.DeviceType as RustDeviceType
import mozilla.components.concept.fxa.FxaService
import mozilla.components.concept.sync.AuthType
import mozilla.components.concept.sync.Avatar
import mozilla.components.concept.sync.DeviceCapability
import mozilla.components.concept.sync.DeviceType
import mozilla.components.concept.sync.OAuthScopedKey
import mozilla.components.concept.sync.SyncEngine
import mozilla.components.concept.sync.TabPrivacy

/**
 * Converts a raw 'action' string into an [AuthType] instance. Actions come to us from FxA during an OAuth login, either
 * over the WebChannel or via the redirect URL.
 */
fun String?.toAuthType(services: Set<FxaService> = emptySet()): AuthType {
    return when (this) {
        "signin" -> AuthType.Signin(services)
        "signup" -> AuthType.Signup(services)
        "pairing" -> AuthType.Pairing(services)
        // We want to gracefully handle an 'action' we don't know about.
        // This also covers the `null` case.
        else -> AuthType.OtherExternal(this, services)
    }
}

/**
 * Captures basic OAuth authentication data (code, state) and any additional data FxA passes along.
 *
 * @property authType Type of authentication which caused this object to be created.
 * @property code OAuth code.
 * @property state OAuth state.
 * @property declinedEngines An optional list of [mozilla.components.concept.sync.SyncEngine]s that user declined to
 *   sync.
 */
data class FxaAuthData(
    val authType: AuthType,
    val code: String,
    val state: String,
    val declinedEngines: Set<SyncEngine>? = null,
) {
    override fun toString(): String {
        return "authType: $authType, code: XXX, state: XXX, declinedEngines: $declinedEngines"
    }
}

// The rest of this file describes translations between fxaclient's internal type definitions and analogous
// types defined by concept-sync. It's a little tedious, but ensures decoupling between abstract
// definitions and a concrete implementation. In practice, this means that concept-sync doesn't need
// impose a dependency on fxaclient native library.

fun AccessTokenInfo.into(): mozilla.components.concept.sync.AccessTokenInfo {
    return mozilla.components.concept.sync.AccessTokenInfo(
        scope = this.scope,
        token = this.token,
        key = this.key?.into(),
        expiresAt = this.expiresAt,
    )
}

/** Converts from rust data type to the [mozilla.components.concept.sync.AttachedClient]. */
fun AttachedClient.into(): mozilla.components.concept.sync.AttachedClient {
    return mozilla.components.concept.sync.AttachedClient(
        clientId = this.clientId,
        deviceId = this.deviceId,
        deviceType = this.deviceType.into(),
        isCurrentSession = isCurrentSession,
        name = this.name,
        createdTime = this.createdTime,
        lastAccessTime = this.lastAccessTime,
        scope = this.scope,
    )
}

fun ScopedKey.into(): OAuthScopedKey {
    return OAuthScopedKey(kid = this.kid, k = this.k, kty = this.kty, scope = this.scope)
}

fun Profile.into(): mozilla.components.concept.sync.Profile {
    return mozilla.components.concept.sync.Profile(
        uid = this.uid,
        email = this.email,
        avatar =
            this.avatar.let {
                Avatar(
                    url = it,
                    isDefault = this.isDefaultAvatar,
                )
            },
        displayName = this.displayName,
    )
}

internal fun RustDeviceType.into(): DeviceType {
    return when (this) {
        RustDeviceType.DESKTOP -> DeviceType.DESKTOP
        RustDeviceType.MOBILE -> DeviceType.MOBILE
        RustDeviceType.TABLET -> DeviceType.TABLET
        RustDeviceType.TV -> DeviceType.TV
        RustDeviceType.VR -> DeviceType.VR
        RustDeviceType.UNKNOWN -> DeviceType.UNKNOWN
    }
}

/** Convert between the native-code DeviceType data class and the one from the corresponding a-c concept. */
fun DeviceType.into(): RustDeviceType {
    return when (this) {
        DeviceType.DESKTOP -> RustDeviceType.DESKTOP
        DeviceType.MOBILE -> RustDeviceType.MOBILE
        DeviceType.TABLET -> RustDeviceType.TABLET
        DeviceType.TV -> RustDeviceType.TV
        DeviceType.VR -> RustDeviceType.VR
        DeviceType.UNKNOWN -> RustDeviceType.UNKNOWN
    }
}

/** Convert between the native-code DeviceCapability data class and the one from the corresponding a-c concept. */
fun DeviceCapability.into(): RustDeviceCapability {
    return when (this) {
        DeviceCapability.SEND_TAB -> RustDeviceCapability.SEND_TAB
        DeviceCapability.CLOSE_TABS -> RustDeviceCapability.CLOSE_TABS
    }
}

/**
 * Convert between the a-c concept DeviceCapability class and the corresponding native-code DeviceCapability data class.
 */
fun RustDeviceCapability.into(): DeviceCapability {
    return when (this) {
        RustDeviceCapability.SEND_TAB -> DeviceCapability.SEND_TAB
        RustDeviceCapability.CLOSE_TABS -> DeviceCapability.CLOSE_TABS
    }
}

/**
 * Convert between the a-c concept DevicePushSubscription class and the corresponding native-code DevicePushSubscription
 * data class.
 */
fun mozilla.components.concept.sync.DevicePushSubscription.into(): RustDevicePushSubscription {
    return RustDevicePushSubscription(
        endpoint = this.endpoint,
        authKey = this.authKey,
        publicKey = this.publicKey,
    )
}

/** Convert between the native-code DevicePushSubscription data class and the one from the corresponding a-c concept. */
fun RustDevicePushSubscription.into(): mozilla.components.concept.sync.DevicePushSubscription {
    return mozilla.components.concept.sync.DevicePushSubscription(
        endpoint = this.endpoint,
        authKey = this.authKey,
        publicKey = this.publicKey,
    )
}

fun Device.into(): mozilla.components.concept.sync.Device {
    return mozilla.components.concept.sync.Device(
        id = this.id,
        isCurrentDevice = this.isCurrentDevice,
        deviceType = this.deviceType.into(),
        displayName = this.displayName,
        lastAccessTime = this.lastAccessTime,
        subscriptionExpired = this.pushEndpointExpired,
        capabilities = this.capabilities.map { it.into() },
        subscription = this.pushSubscription?.into(),
    )
}

fun mozilla.components.concept.sync.Device.into(): Device {
    return Device(
        id = this.id,
        isCurrentDevice = this.isCurrentDevice,
        deviceType = this.deviceType.into(),
        displayName = this.displayName,
        lastAccessTime = this.lastAccessTime,
        pushEndpointExpired = this.subscriptionExpired,
        capabilities = this.capabilities.map { it.into() },
        pushSubscription = this.subscription?.into(),
    )
}

fun TabHistoryEntry.into(): mozilla.components.concept.sync.TabData {
    return mozilla.components.concept.sync.TabData(
        title = this.title,
        url = this.url,
        privacy = if (this.isPrivate) TabPrivacy.Private else TabPrivacy.Normal,
    )
}

fun mozilla.components.concept.sync.TabData.into(): TabHistoryEntry {
    return TabHistoryEntry(
        title = this.title,
        url = this.url,
        isPrivate = this.privacy == TabPrivacy.Private,
    )
}

fun AccountEvent.into(): mozilla.components.concept.sync.AccountEvent {
    return when (this) {
        is AccountEvent.CommandReceived ->
            mozilla.components.concept.sync.AccountEvent.DeviceCommandIncoming(command = this.command.into())
        is AccountEvent.ProfileUpdated -> mozilla.components.concept.sync.AccountEvent.ProfileUpdated
        is AccountEvent.AccountAuthStateChanged -> mozilla.components.concept.sync.AccountEvent.AccountAuthStateChanged
        is AccountEvent.AccountDestroyed -> mozilla.components.concept.sync.AccountEvent.AccountDestroyed
        is AccountEvent.DeviceConnected ->
            mozilla.components.concept.sync.AccountEvent.DeviceConnected(deviceName = this.deviceName)
        is AccountEvent.DeviceDisconnected ->
            mozilla.components.concept.sync.AccountEvent.DeviceDisconnected(
                deviceId = this.deviceId,
                isLocalDevice = this.isLocalDevice,
            )
        is AccountEvent.Unknown -> mozilla.components.concept.sync.AccountEvent.Unknown
    }
}

fun IncomingDeviceCommand.into(): mozilla.components.concept.sync.DeviceCommandIncoming {
    return when (this) {
        is IncomingDeviceCommand.TabReceived -> this.into()
        is IncomingDeviceCommand.TabsClosed -> this.into()
    }
}

fun IncomingDeviceCommand.TabReceived.into(): mozilla.components.concept.sync.DeviceCommandIncoming.TabReceived {
    return mozilla.components.concept.sync.DeviceCommandIncoming.TabReceived(
        from = this.sender?.into(),
        entries = this.payload.entries.map { it.into() },
    )
}

fun IncomingDeviceCommand.TabsClosed.into(): mozilla.components.concept.sync.DeviceCommandIncoming.TabsClosed {
    return mozilla.components.concept.sync.DeviceCommandIncoming.TabsClosed(
        from = this.sender?.into(),
        urls = this.payload.urls,
    )
}
