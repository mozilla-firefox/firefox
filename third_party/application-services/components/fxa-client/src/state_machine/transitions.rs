/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

//! FxA state machine transition function.
//!
//! Each `match` arm reads top-to-bottom as imperative Rust. Use
//! `.to_state_machine_err(|| target)?` to attach the landing state on failure.

use crate::internal::{scopes, FirefoxAccount};
use crate::state_machine::helpers::{ResultExt, StateMachineErr};
use crate::{AuthorizationStatus, Error, FxaEvent, FxaState};

/// Transition the FSM from `from` given `event`.
pub fn transition(
    account: &mut FirefoxAccount,
    from: FxaState,
    event: FxaEvent,
) -> std::result::Result<FxaState, StateMachineErr> {
    use FxaEvent as E;
    use FxaState as S;

    match (from, event) {
        // ── From Uninitialized ──────────────────────────────────────────
        (S::Uninitialized, E::Initialize { device_config }) => match account.get_initial_state() {
            S::AuthIssues => Ok(S::AuthIssues),
            S::Connected => {
                // For connected accounts, rerun ensure_capabilities() since it's possible the
                // capabilities have changed since the last run -- for example because the user
                // upgraded Firefox.
                account
                    .ensure_capabilities(&device_config.capabilities)
                    // TODO(bug 2070265): stay in the connected state on network and other expected errors.
                    .to_state_machine_err(|| S::AuthIssues)?;
                Ok(S::Connected)
            }
            state => Ok(state),
        },

        // ── From Disconnected ───────────────────────────────────────────
        (
            S::Disconnected,
            E::BeginOAuthFlow {
                service,
                scopes,
                entrypoint,
            },
        ) => {
            let scope_refs: Vec<&str> = scopes.iter().map(String::as_str).collect();
            let oauth_url = account
                .begin_oauth_flow(&service, &scope_refs, &entrypoint)
                .to_state_machine_err(|| S::Disconnected)?;
            Ok(S::Authenticating {
                oauth_url,
                initial_state: Box::new(S::Disconnected),
            })
        }
        (
            S::Disconnected,
            E::BeginPairingFlow {
                pairing_url,
                service,
                scopes,
                entrypoint,
            },
        ) => {
            let scope_refs: Vec<&str> = scopes.iter().map(String::as_str).collect();
            let oauth_url = account
                .begin_pairing_flow(&pairing_url, &service, &scope_refs, &entrypoint)
                .to_state_machine_err(|| S::Disconnected)?;
            Ok(S::Authenticating {
                oauth_url,
                initial_state: Box::new(S::Disconnected),
            })
        }

        // ── From Authenticating ─────────────────────────────────────────
        (S::Authenticating { initial_state, .. }, E::CompleteOAuthFlow { code, state }) => {
            account
                .complete_oauth_flow(&code, &state)
                .to_state_machine_err(|| (*initial_state).clone())?;

            // Initial state was Connected: device is already initialized, skip the call.
            if !matches!(*initial_state, S::Connected) {
                let dc = account.device_config.clone().expect(
                    "device_config must be set before transition runs (Initialize event seeds it)",
                );

                account
                    .initialize_device(&dc.name, dc.device_type, &dc.capabilities)
                    // Move to `Disconnected` if `initialize_device` fails since that means we
                    // didn't register our device name and there's no recovery path to register it
                    // in the future.  Failures should be unlikely at this point since we just made
                    // a bunch of successful network requests.
                    //
                    // https://bugzilla.mozilla.org/show_bug.cgi?id=2092191
                    .to_state_machine_err(|| {
                        account.disconnect();
                        FxaState::Disconnected
                    })?;
            }

            Ok(S::Connected)
        }
        (S::Authenticating { initial_state, .. }, E::CancelOAuthFlow) => Ok(*initial_state),
        (S::Authenticating { .. }, E::Disconnect) => {
            account.disconnect();
            Ok(S::Disconnected)
        }
        (
            S::Authenticating { initial_state, .. },
            E::BeginOAuthFlow {
                service,
                scopes,
                entrypoint,
            },
        ) => {
            let scope_refs: Vec<&str> = scopes.iter().map(String::as_str).collect();
            let oauth_url = account
                .begin_oauth_flow(&service, &scope_refs, &entrypoint)
                .to_state_machine_err(|| (*initial_state).clone())?;
            Ok(S::Authenticating {
                oauth_url,
                initial_state,
            })
        }
        (
            S::Authenticating { initial_state, .. },
            E::BeginPairingFlow {
                pairing_url,
                service,
                scopes,
                entrypoint,
            },
        ) => {
            let scope_refs: Vec<&str> = scopes.iter().map(String::as_str).collect();
            let oauth_url = account
                .begin_pairing_flow(&pairing_url, &service, &scope_refs, &entrypoint)
                .to_state_machine_err(|| (*initial_state).clone())?;
            Ok(S::Authenticating {
                oauth_url,
                initial_state,
            })
        }
        // A WebChannel password change while an OAuth flow is in progress
        // is a no-op; let the flow finish. Should be rare in practice.
        (s @ S::Authenticating { .. }, E::WebChannelPasswordChange { .. }) => {
            crate::warn!("WebChannel password change received while Authenticating; ignoring");
            Ok(s)
        }

        // ── From Connected ──────────────────────────────────────────────
        (S::Connected, E::Disconnect) => {
            account.disconnect();
            Ok(S::Disconnected)
        }
        (S::Connected, E::CheckAuthorizationStatus) => {
            Ok(match account.check_authorization_status() {
                AuthorizationStatus::Valid => S::Connected,
                AuthorizationStatus::Invalid => S::AuthIssues,
                // Disconnect the user if the account is deleted
                // https://bugzilla.mozilla.org/show_bug.cgi?id=1866536
                AuthorizationStatus::Deleted => S::Disconnected,
                // Keep the user in the `Connected` state in the face of inconclusive checks, In
                // particular, we want to stay in `Connected` in the face of network errors and
                // circuit breaker errors.
                AuthorizationStatus::Unknown => S::Connected,
            })
        }
        (S::Connected, E::CallGetProfile) => {
            account.get_profile(true).to_state_machine_err(|| {
                // This is called from the debug menu for debugging auth issues.
                // If this fails, assume it's because of a bad refresh token.
                S::AuthIssues
            })?;
            Ok(S::Connected)
        }
        (
            S::Connected,
            E::BeginOAuthFlow {
                service,
                scopes,
                entrypoint,
            },
        ) => {
            // OAuth flow from a connected user (e.g. authorizing additional scopes).
            // Lands back at Connected after CompleteOAuthFlow since the device is
            // already initialized.

            let scope_refs: Vec<&str> = scopes.iter().map(String::as_str).collect();
            let oauth_url = account
                .begin_oauth_flow(&service, &scope_refs, &entrypoint)
                .to_state_machine_err(|| S::Connected)?;
            Ok(S::Authenticating {
                oauth_url,
                initial_state: Box::new(S::Connected),
            })
        }
        (S::Connected, E::WebChannelPasswordChange { json_payload }) => {
            // The inner call swaps the session token for a new refresh token and re-registers
            // the device record (push subscription, commands, etc) against the new token.
            account
                .handle_web_channel_password_change(&json_payload)
                .to_state_machine_err(|| S::AuthIssues)?;
            Ok(S::Connected)
        }

        // ── From AuthIssues ─────────────────────────────────────────────
        (
            S::AuthIssues,
            E::BeginOAuthFlow {
                service,
                scopes,
                entrypoint,
            },
        ) => {
            // Request all scopes that we had before moving to `AuthIssues`
            // https://bugzilla.mozilla.org/show_bug.cgi?id=2065982
            let scopes = merge_scopes(scopes, account.last_refresh_token_scopes());
            let scope_refs: Vec<&str> = scopes.iter().map(String::as_str).collect();
            let oauth_url = account
                .begin_oauth_flow(&service, &scope_refs, &entrypoint)
                .to_state_machine_err(|| S::AuthIssues)?;
            Ok(S::Authenticating {
                oauth_url,
                initial_state: Box::new(S::AuthIssues),
            })
        }
        (S::AuthIssues, E::Disconnect) => {
            account.disconnect();
            Ok(S::Disconnected)
        }
        (S::AuthIssues, E::WebChannelPasswordChange { json_payload }) => {
            // A concurrent sync/401 may have pushed us here before the webchannel ran. The new
            // session token recovers us; device re-registration will be handled inside the inner call.
            account
                .handle_web_channel_password_change(&json_payload)
                .to_state_machine_err(|| S::AuthIssues)?;
            Ok(S::Connected)
        }

        // ── Other transitions  ─────────────────────────────────
        (from_state, E::CheckAuthorizationStatus) => {
            // Ignore `CheckAuthorizationStatus` from other states.
            // We want the app to be able to send this event whenever they want,
            // without generating an error.
            // If we're in a state where we can't run a check, then just ignore it.
            error_support::debug!("Ignoring `CheckAuthorizationStatus` from {from_state:?}");
            Ok(from_state)
        }
        (S::Disconnected, FxaEvent::Disconnect) => {
            // Ignore Disconnect from the Disconnected state.
            //
            // This makes it idempotent and safe to send from any state.
            // https://bugzilla.mozilla.org/show_bug.cgi?id=2061224
            Ok(S::Disconnected)
        }

        // ── Invalid (state, event) pair ─────────────────────────────────
        (state, event) => Err(StateMachineErr::Fatal(Box::new(
            Error::InvalidStateTransition(format!("{state} -> {event}")),
        ))),
    }
}

fn merge_scopes<'a>(
    mut requested_scopes: Vec<String>,
    previous_scopes: impl IntoIterator<Item = &'a String>,
) -> Vec<String> {
    let mut previous_scopes = previous_scopes.into_iter().peekable();

    if previous_scopes.peek().is_none() {
        // previous_scopes should only be empty when it comes from a profile that was saved before
        // we started saving the last refresh token scopes.  In that case, then the previous scopes
        // were almost certainly sync and profile.
        return merge_scopes(
            requested_scopes,
            [&scopes::OLD_SYNC.into(), &scopes::PROFILE.into()],
        );
    }

    // Note: iterating over previous_scopes is non-deterministic, but that's fine since the code
    // later on sorts scopes alphabetically (when `oauth_flow` calls `normalize_scopes`).
    for scope in previous_scopes {
        if !requested_scopes.contains(scope) {
            requested_scopes.push(scope.to_string());
        }
    }
    requested_scopes
}

#[cfg(test)]
mod tests {
    //! Tests for the I/O-free transition arms (cancel-oauth, invalid combos).
    use super::*;
    use crate::{DeviceConfig, DeviceType};

    fn mock_account() -> crate::internal::FirefoxAccount {
        use crate::internal::config::Config;
        crate::internal::FirefoxAccount::with_config(
            Config::new_with_mock_well_known_fxa_client_configuration(
                "https://mock-fxa.example.com",
                "12345678",
                "https://foo.bar",
            ),
        )
    }

    fn authenticating_from(initial_state: FxaState) -> FxaState {
        FxaState::Authenticating {
            oauth_url: "https://example.com/oauth".to_owned(),
            initial_state: Box::new(initial_state),
        }
    }

    #[test]
    fn cancel_oauth_returns_to_initial_state() {
        nss_as::ensure_initialized();
        for state in [
            FxaState::Disconnected,
            FxaState::AuthIssues,
            FxaState::Connected,
        ] {
            let mut account = mock_account();
            let result = transition(
                &mut account,
                authenticating_from(state.clone()),
                FxaEvent::CancelOAuthFlow,
            );
            assert_eq!(result.unwrap(), state);
        }
    }

    fn assert_fatal_invalid_transition(result: std::result::Result<FxaState, StateMachineErr>) {
        match result {
            Err(StateMachineErr::Fatal(cause)) => {
                assert!(matches!(*cause, Error::InvalidStateTransition(_)));
            }
            Err(StateMachineErr::Handled { .. }) => {
                panic!("expected Fatal(InvalidStateTransition), got Handled")
            }
            Ok(s) => panic!("expected InvalidStateTransition, got Ok({s:?})"),
        }
    }

    #[test]
    fn invalid_state_event_pair_returns_fatal_invalid_state_transition() {
        nss_as::ensure_initialized();
        let mut account = mock_account();
        let device_config = DeviceConfig {
            name: "test-device".to_owned(),
            device_type: DeviceType::Mobile,
            capabilities: vec![],
        };
        let result = transition(
            &mut account,
            FxaState::Connected,
            FxaEvent::Initialize { device_config },
        );
        assert_fatal_invalid_transition(result);
    }

    #[test]
    fn uninitialized_disconnect_invalid() {
        nss_as::ensure_initialized();
        let mut account = mock_account();
        let result = transition(&mut account, FxaState::Uninitialized, FxaEvent::Disconnect);
        assert_fatal_invalid_transition(result);
    }

    #[test]
    fn disconnect_is_idempotent() {
        nss_as::ensure_initialized();
        // `Disconnect` should be valid from all states and always result in the user being
        // disconnected.
        let mut account = mock_account();

        assert_eq!(
            transition(&mut account, FxaState::Connected, FxaEvent::Disconnect).unwrap(),
            FxaState::Disconnected
        );

        assert_eq!(
            transition(&mut account, FxaState::AuthIssues, FxaEvent::Disconnect).unwrap(),
            FxaState::Disconnected
        );

        assert_eq!(
            transition(
                &mut account,
                FxaState::Authenticating {
                    oauth_url: "test".into(),
                    initial_state: Box::new(FxaState::Disconnected),
                },
                FxaEvent::Disconnect
            )
            .unwrap(),
            FxaState::Disconnected
        );

        assert_eq!(
            transition(&mut account, FxaState::Disconnected, FxaEvent::Disconnect).unwrap(),
            FxaState::Disconnected
        );
    }

    fn assert_handled_lands_at(
        result: std::result::Result<FxaState, StateMachineErr>,
        expected: FxaState,
    ) {
        match result {
            Err(StateMachineErr::Handled { target, .. }) => assert_eq!(target, expected),
            Err(StateMachineErr::Fatal(cause)) => panic!("expected Handled, got Fatal({cause:?})"),
            Ok(s) => panic!("expected Handled, got Ok({s:?})"),
        }
    }

    #[test]
    fn connected_web_channel_password_change_is_valid_transition() {
        nss_as::ensure_initialized();
        let mut account = mock_account();
        let result = transition(
            &mut account,
            FxaState::Connected,
            FxaEvent::WebChannelPasswordChange {
                json_payload: "{}".to_owned(),
            },
        );
        assert_handled_lands_at(result, FxaState::AuthIssues);
    }

    #[test]
    fn auth_issues_web_channel_password_change_is_valid_transition() {
        nss_as::ensure_initialized();
        let mut account = mock_account();
        let result = transition(
            &mut account,
            FxaState::AuthIssues,
            FxaEvent::WebChannelPasswordChange {
                json_payload: "{}".to_owned(),
            },
        );
        assert_handled_lands_at(result, FxaState::AuthIssues);
    }

    #[test]
    fn authenticating_web_channel_password_change_stays_in_authenticating() {
        nss_as::ensure_initialized();
        let mut account = mock_account();
        let from = authenticating_from(FxaState::Connected);
        let result = transition(
            &mut account,
            from.clone(),
            FxaEvent::WebChannelPasswordChange {
                json_payload: "{}".to_owned(),
            },
        );
        assert_eq!(result.unwrap(), from);
    }

    #[test]
    fn test_merge_scopes() {
        fn check_merge(requested: &[&str], existing: &[&str], expected: &[&str]) {
            let requested: Vec<String> = requested.iter().map(|s| s.to_string()).collect();
            let existing: Vec<String> = existing.iter().map(|s| s.to_string()).collect();
            let expected: Vec<String> = expected.iter().map(|s| s.to_string()).collect();
            assert_eq!(merge_scopes(requested, &existing), expected);
        }

        check_merge(&["a"], &["b"], &["a", "b"]);
        check_merge(&["a"], &["a", "b"], &["a", "b"]);
        check_merge(&["a", "b"], &["a"], &["a", "b"]);
        check_merge(&["a", "b"], &["a", "c"], &["a", "b", "c"]);

        // If previous_scopes is empty, then it should fall back to the sync and profile scope
        check_merge(&["a"], &[], &["a", scopes::OLD_SYNC, scopes::PROFILE]);
    }
}
