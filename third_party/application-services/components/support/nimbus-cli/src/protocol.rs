// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

pub mod android;
mod devicectl;
#[cfg(test)]
mod helpers;
pub mod ios;

use serde_json::Value;

pub use crate::protocol::android::AndroidApp;
pub use crate::protocol::ios::IosApp;

/// Instructions for an Nimbus client application.
///
/// This determines if the nimbus-cli integration in the application will be
/// invoked and what actions it will take.
#[derive(Clone, Debug, Default)]
pub struct LaunchProtocol<'a> {
    /// Reset the database before invoking the given action.
    pub reset_db: bool,

    /// Log the state of the internal enrollment store after performing the
    /// action.
    pub log_state: bool,

    /// An optional action to perform.
    pub action: Option<LaunchAction<'a>>,
}

/// An action the application will take upon opening.
#[derive(Clone, Debug)]
pub enum LaunchAction<'a> {
    /// Set the set of local experiments to the given payload and then apply
    /// them.
    SetExperiments(&'a Value),

    /// Evaluate the given JEXL expression and print the result.
    EvalJexl(&'a str),
}

impl<'a> LaunchProtocol<'a> {
    pub fn setting_experiments(experiments: &'a Value) -> Self {
        Self {
            action: Some(LaunchAction::SetExperiments(experiments)),
            ..Default::default()
        }
    }

    pub fn evaluating_jexl(jexl_expression: &'a str) -> Self {
        Self {
            action: Some(LaunchAction::EvalJexl(jexl_expression)),
            ..Default::default()
        }
    }

    pub fn logging_state(self, log_state: bool) -> Self {
        Self { log_state, ..self }
    }

    pub fn resetting_db(self, reset_db: bool) -> Self {
        Self { reset_db, ..self }
    }

    pub fn has_actions(&self) -> bool {
        self.reset_db || self.log_state || self.action.is_some()
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum LaunchableApp {
    Android(AndroidApp),
    Ios(IosApp),
}
