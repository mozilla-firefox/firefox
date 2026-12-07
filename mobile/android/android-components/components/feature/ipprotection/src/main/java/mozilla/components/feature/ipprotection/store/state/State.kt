/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

@file:OptIn(ExperimentalAndroidComponentsApi::class)

package mozilla.components.feature.ipprotection.store.state

import java.util.IllformedLocaleException
import java.util.Locale
import mozilla.components.ExperimentalAndroidComponentsApi
import mozilla.components.concept.engine.ipprotection.CurrentAuthProvider
import mozilla.components.concept.engine.ipprotection.IPProtectionHandler
import mozilla.components.concept.engine.ipprotection.ServiceState
import mozilla.components.concept.sync.FxAEntryPoint
import mozilla.components.lib.state.State

/**
 * State stored by the feature to drive UI and decisions.
 *
 * @property eligibilityStatus Whether the device is eligible of using the service.
 * @property proxyStatus The proxy state.
 * @property serviceStatus The state of the IPProtection service.
 * @property currentAuthProvider The auth provider the IPProtection service uses.
 * @property usageQuota The usage quota in the current cycle, or null if unavailable.
 * @property usageQuotaResetPromptPending Whether the usage quota reset prompt is pending.
 * @property accountState The state of the authenticator being used.
 * @property lastError The last error received from the IPProtection service.
 * @property proxyActivation Tracks recent activation or deactivation state changes. See [ProxyActivation].
 * @property proxyRequest The proxy request
 *   [mozilla.components.feature.ipprotection.store.middleware.IPProtectionEngineMiddleware] is running, or null when it
 *   runs none.
 * @property locationState The location selection state.
 */
data class IPProtectionState(
    val eligibilityStatus: EligibilityStatus = EligibilityStatus.Unknown,
    val proxyStatus: ProxyStatus = Uninitialized,
    val serviceStatus: ServiceState = ServiceState.Uninitialized,
    val currentAuthProvider: CurrentAuthProvider = CurrentAuthProvider.Unknown,
    val usageQuota: UsageQuota? = null,
    val usageQuotaResetPromptPending: Boolean = false,
    val accountState: AccountState = AccountState(),
    val lastError: String? = null,
    val proxyActivation: ProxyActivation = ProxyActivation.Idle,
    val proxyRequest: ProxyRequest? = null,
    val locationState: LocationState = LocationState(),
) : State

/** Convenience function for eligibility. */
val IPProtectionState.isEligible
    get() = eligibilityStatus == EligibilityStatus.Eligible

/**
 * The combined state of an FxA account pertinent to IP Protection.
 *
 * @property status The state of the authenticator being used.
 * @property authEntrypoint The entry point for a pending authentication request.
 */
data class AccountState(
    val status: AccountStatus = AccountStatus.Uninitialized,
    val authEntrypoint: FxAEntryPoint? = null,
)

/**
 * Holds the location related data.
 *
 * @property selectedLocation The location to use when connecting to VPN.
 * @property locations The list of locations for user to choose from.
 * @property updateState the state of the location list update.
 */
data class LocationState(
    val selectedLocation: Location = Recommended,
    val locations: List<Location> = listOf(Recommended),
    val updateState: LocationListUpdateState = LocationListUpdateState.NotRequested,
)

/**
 * A sealed interface to represent a selectable location.
 *
 * @property countryCode ISO 3166-1 alpha-2 code of the location, or `null`.
 */
sealed interface Location {
    val countryCode: String?
}

/** The "recommended" (default) location, letting the proxy pick the server automatically. */
object Recommended : Location {
    override val countryCode: String? = null
}

/**
 * A specific country from the IP protection proxy server list.
 *
 * @property countryCode ISO 3166-1 alpha-2 country code.
 * @property available Whether the country could be selected as the active proxy.
 */
data class Country(
    override val countryCode: String,
    val available: Boolean,
) : Location {

    /** Returns the country name localized for a [locale]. If localization fails, returns raw [countryCode]. */
    fun displayName(locale: Locale): String =
        try {
            Locale.Builder().setRegion(countryCode).build().getDisplayCountry(locale)
        } catch (_: IllformedLocaleException) {
            countryCode
        }
}

/** Represents the state of the location list update. */
sealed class LocationListUpdateState {
    /** The default, "no request yet", state. */
    data object NotRequested : LocationListUpdateState()

    /** A pending update request. */
    data object Requested : LocationListUpdateState()

    /** The location list has been updated. */
    data object Updated : LocationListUpdateState()

    /** The location list update failed. */
    data object Failed : LocationListUpdateState()
}

/** A proxy request run by [mozilla.components.feature.ipprotection.store.middleware.IPProtectionEngineMiddleware]. */
sealed class ProxyRequest {
    /**
     * Turning the proxy on.
     *
     * @property countryCode ISO 3166-1 alpha-2 country code for the proxy location, or null to use the recommended
     *   default.
     */
    data class Activate(val countryCode: String?) : ProxyRequest()

    /** Turning the proxy off. */
    data object Deactivate : ProxyRequest()

    /**
     * Moving the running proxy to another location.
     *
     * @property countryCode ISO 3166-1 alpha-2 country code for the proxy location, or null to use the recommended
     *   default.
     */
    data class SwitchLocation(val countryCode: String?) : ProxyRequest()
}

/**
 * Represents the lifecycle of the FxA account as it pertains to the IP protection service.
 *
 * We have a separation of authentication and authorization so that we can decide which scopes or services to use. With
 * FxA today, a device will have the VPN scope included in the authorization flow, where-as in current Android code, we
 * do not have Sync decoupled from FxA, so we need to authenticate with the VPN and Sync scopes. For this reason, we
 * have divergent flows.
 *
 * To avoid re-requesting an auth flow, we have the intermediary (UI) states `Needs*`, `Requesting*`, and `Awaiting*`:
 *
 * A user is prompted to auth with the [NeedsAuthorization] and [NeedsAuthentication]. We get here when the
 * [mozilla.components.feature.ipprotection.store.IPProtectionStore] deduces that our engine requires a valid auth token
 * to proceed.
 *
 * An observers use the [RequestingAuthorization] and [RequestingAuthentication] states to know we need to initiate an
 * auth flow. The observers are typically some form of UI driver that needs to trigger the flow.
 *
 * A user can leave an incomplete flow at any time in the UI, in which case we need to return to the top of the previous
 * branch. The [AwaitingAuthentication] and [AwaitingAuthorization] let us do this.
 *
 * Whether the flow is successful or not, we try to end with [AwaitingEnrollment]. If we received this event with a
 * result from the account manager, then we can move forward to [EnrolledAndEntitled] on success, otherwise we go back
 * into the [NeedsAuthorization] state so the user can retry enrollment.
 *
 * There are two "ready-ish" states. [Authenticated] means the user is signed in to FxA and the VPN scope has been
 * granted, but we have not yet confirmed they are entitled to use the service. [EnrolledAndEntitled] means the service
 * is ready and the user can turn protection on at any time. Entitlement is normally sourced from the engine (an
 * `EngineStateChanged` reporting `ServiceState.Ready`); the [AwaitingEnrollment] -> [EnrolledAndEntitled] path is only
 * used for the very first enrollment.
 *
 * The optional [TryAgain] is typically used to re-notify the engine that we have an account in a valid auth state, and
 * it's safe to re-request an access token, if needed.
 *
 * Happy-path state transitions (rollback, [AuthFailed], and [TryAgain] edges are omitted for clarity):
 * ```
 *
 *                      +---------------+
 *                      | Uninitialized |
 *                      +-------+-------+
 *                              |
 *                              v
 *                      +---------------+
 *                      |   WarmingUp   |----------------------+
 *                      +--+--------+---+                      |
 *                         |        |                          |
 *               +---------+        +---------+                |
 *               v                            v                |
 *   +---------------------+      +----------------------+     |
 *   | NeedsAuthentication |      |  NeedsAuthorization  |     |
 *   +----------+----------+      +-----------+----------+     |
 *              |                             |                |
 *              v                             v                |
 *   +--------------------------+  +-------------------------+ |
 *   | RequestingAuthentication |  | RequestingAuthorization | |
 *   +-------------+------------+  +-------------+-----------+ |
 *                 |                             |             |
 *                 v                             v             |
 *   +--------------------------+  +-------------------------+ |
 *   |  AwaitingAuthentication  |  |   AwaitingAuthorization | |
 *   +-------------+------------+  +-------------+-----------+ |
 *                 |                             |             |
 *                 +--------------+--------------+             |
 *                                v                            v
 *                     +--------------------+      +---------------+
 *                     | AwaitingEnrollment |      | Authenticated |
 *                     +---------+----------+      +-------+-------+
 *                               |                         |
 *                               +------------+------------+
 *                                            v
 *                                +---------------------+
 *                                | EnrolledAndEntitled |
 *                                +---------------------+
 * ```
 */
enum class AccountStatus {
    /** Unknown account state. */
    Uninitialized,

    /** First warmup to see if we need to authenticate or authorize. */
    WarmingUp,

    /** The user is not signed in. */
    NoAccount,

    /** Account is in an incomplete state. */
    NeedsAuthentication,

    /** Start Authenticating. */
    RequestingAuthentication,

    /** Account was in a good state, but authorization is needed. */
    NeedsAuthorization,

    /** Start authorization. */
    RequestingAuthorization,

    /**
     * An intermediary auth state that originates from [RequestingAuthentication] can lead to [AuthFailed],
     * [AwaitingEnrollment], or never completes.
     */
    AwaitingAuthentication,

    /**
     * An intermediary auth state that originates from [RequestingAuthorization] can lead to [AuthFailed],
     * [AwaitingEnrollment], or never completes.
     */
    AwaitingAuthorization,

    /**
     * An intermediary auth state that can start from [AwaitingAuthorization] or [AwaitingAuthentication] that tells us
     * the user has successfully passed fxa auth and moved to enrolling with the [IPProtectionHandler].
     */
    AwaitingEnrollment,

    /** An auth flow was exited abruptly. */
    AuthFailed,

    /** The user is authenticated in the FXA, but we do not know yet if they are entitled to use vpn. */
    Authenticated,

    /** The user is ready to use the service, and able to turn it on at any moment. */
    EnrolledAndEntitled,

    /**
     * An experimental API that tries to re-notify the IP Protection internals to try to fetch the access token again.
     */
    TryAgain,
}
