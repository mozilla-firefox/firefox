/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.store

import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import mozilla.components.feature.enterprise.sso.ConsoleClient
import mozilla.components.feature.enterprise.sso.ConsoleConfig
import mozilla.components.feature.enterprise.sso.ConsoleException
import mozilla.components.feature.enterprise.sso.DevicePostureProvider
import mozilla.components.feature.enterprise.sso.ReauthRequiredException
import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store
import mozilla.components.support.base.log.logger.Logger

/**
 * Sends the network requests that start from an SSO state transition, and dispatches their results.
 *
 * The store runs the middleware under its lock. This middleware reads the state before and after `next(action)`, so it
 * sees each transition one time only. Thus it starts one redemption for [SsoState.Redeeming] and one refresh for
 * [SsoState.Refreshing], also if many callers dispatch the same action. The network requests run in [scope], not under
 * the store lock.
 *
 * @param clientFactory makes a [ConsoleClient] for a console address.
 * @param postureProvider collects the device posture for each token request.
 * @param scope the scope for the network requests. Use a scope that lives as long as the store.
 */
class EnterpriseSsoMiddleware(
    private val clientFactory: (ConsoleConfig) -> ConsoleClient,
    private val postureProvider: DevicePostureProvider,
    private val scope: CoroutineScope,
) : Middleware<EnterpriseState, EnterpriseAction> {
    private val logger = Logger("EnterpriseSso")

    override fun invoke(
        store: Store<EnterpriseState, EnterpriseAction>,
        next: (EnterpriseAction) -> Unit,
        action: EnterpriseAction,
    ) {
        val before = store.state.sso
        next(action)
        val after = store.state.sso

        when {
            before is SsoState.AwaitingCallback && after is SsoState.Redeeming -> redeem(store, after)
            before is SsoState.SignedIn && after is SsoState.Refreshing -> refresh(store, before)
        }
    }

    private fun redeem(store: Store<EnterpriseState, EnterpriseAction>, redeeming: SsoState.Redeeming) =
        launchWithResult(store, onStopped = SsoAction.Failed("Token redemption stopped", FailureType.SignIn)) {
            try {
                val posture = postureProvider.collect(redeeming.callback.postureConfig)
                val tokens =
                    clientFactory(redeeming.console).redeemOneTimeToken(redeeming.callback.oneTimeToken, posture)
                SsoAction.TokensIssued(redeeming.callback, tokens, posture)
            } catch (e: ConsoleException) {
                logger.error("Token redemption failed", e)
                SsoAction.Failed("Token redemption failed: ${e.message}", FailureType.SignIn)
            } catch (e: IOException) {
                logger.error("Token redemption failed", e)
                SsoAction.Failed("Token redemption failed: network error", FailureType.SignIn)
            }
        }

    /** Refreshes the tokens of [session], the state before [SsoState.Refreshing]. */
    private fun refresh(store: Store<EnterpriseState, EnterpriseAction>, session: SsoState.SignedIn) =
        launchWithResult(
            store,
            onStopped = SsoAction.Failed("Token refresh stopped. Sign in again.", FailureType.Refresh),
        ) {
            try {
                val posture = postureProvider.collect(session.tokens.postureConfig)
                val tokens = clientFactory(session.console).refreshTokens(session.tokens.refreshToken, posture)
                SsoAction.TokensRefreshed(
                    session.copy(tokens = tokens, lastPosture = posture, refreshCount = session.refreshCount + 1)
                )
            } catch (e: ReauthRequiredException) {
                logger.error("Refresh token refused", e)
                SsoAction.Failed("Refresh token refused (HTTP ${e.status}). Sign in again.", FailureType.Refresh)
            } catch (e: ConsoleException) {
                logger.error("Token refresh failed", e)
                SsoAction.Failed("Token refresh failed (HTTP ${e.status}). Sign in again.", FailureType.Refresh)
            } catch (e: IOException) {
                logger.error("Token refresh failed", e)
                SsoAction.Failed("Token refresh failed: network error. Sign in again.", FailureType.Refresh)
            }
        }

    /**
     * Runs [block] in [scope] and dispatches its result. If [block] throws an exception that it did not catch, or the
     * coroutine is cancelled (also before it started), it dispatches [onStopped]. Otherwise the state stays in
     * [SsoState.Redeeming] or [SsoState.Refreshing], and the callers that wait for the result wait forever. No
     * exception reaches [scope], so the scope does not need a `CoroutineExceptionHandler`.
     */
    @Suppress("TooGenericExceptionCaught")
    private fun launchWithResult(
        store: Store<EnterpriseState, EnterpriseAction>,
        onStopped: SsoAction,
        block: suspend () -> SsoAction,
    ): Job =
        scope
            .launch {
                val result =
                    try {
                        block()
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        logger.error("Token request failed", e)
                        onStopped
                    }
                store.dispatch(result)
            }
            .apply {
                // If the scope is cancelled before the coroutine starts, the coroutine body never runs. The completion
                // handler runs in all cases.
                invokeOnCompletion { cause -> if (cause != null) store.dispatch(onStopped) }
            }
}
