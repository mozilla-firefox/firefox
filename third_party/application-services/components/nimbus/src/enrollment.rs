// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use std::collections::{HashMap, HashSet};
use std::fmt::{self, Display};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_derive::{Deserialize, Serialize};

use crate::defaults::Defaults;
#[cfg(feature = "stateful")]
use crate::error::NimbusLocalizationError;
use crate::error::{NimbusError, Result, debug, warn};
use crate::evaluator::evaluate_enrollment;
use crate::json;
#[cfg(feature = "stateful")]
use crate::json::{replace_l10n_in_map, validate_l10n_in_map};
#[cfg(feature = "stateful")]
use crate::stateful::gecko_prefs::{GeckoPrefStore, OriginalGeckoPref, PrefUnenrollReason};
use crate::{
    AvailableRandomizationUnits, Experiment, FeatureConfig, NimbusTargetingHelper,
    SLUG_REPLACEMENT_PATTERN,
};

pub(crate) const PREVIOUS_ENROLLMENTS_GC_TIME: Duration = Duration::from_secs(365 * 24 * 3600);

// These are types we use internally for managing enrollments.
// ⚠️ Attention : Changes to this type should be accompanied by a new test  ⚠️
// ⚠️ in `src/stateful/tests/test_enrollment_bw_compat.rs` below, and may require a DB migration. ⚠️
#[derive(Deserialize, Serialize, Debug, Clone, Hash, Eq, PartialEq)]
pub enum EnrolledReason {
    /// A normal enrollment as per the experiment's rules.
    Qualified,
    /// Explicit opt-in.
    OptIn,
    #[cfg(feature = "stateful")]
    /// Opt-in via Firefox Labs.
    FirefoxLabsOptIn,
}

impl Display for EnrolledReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        Display::fmt(
            match self {
                EnrolledReason::Qualified => "Qualified",
                EnrolledReason::OptIn => "OptIn",
                #[cfg(feature = "stateful")]
                EnrolledReason::FirefoxLabsOptIn => "FirefoxLabsOptIn",
            },
            f,
        )
    }
}

// These are types we use internally for managing non-enrollments.

// ⚠️ Attention : Changes to this type should be accompanied by a new test  ⚠️
// ⚠️ in `src/stateful/tests/test_enrollment_bw_compat.rs` below, and may require a DB migration. ⚠️
#[derive(Deserialize, Serialize, Debug, Clone, Hash, Eq, PartialEq)]
#[allow(deprecated)]
pub enum NotEnrolledReason {
    /// The experiment targets a different application.
    DifferentAppName,
    /// The experiment targets a different channel.
    DifferentChannel,
    /// The experiment enrollment is paused.
    EnrollmentsPaused,
    /// The experiment used a feature that was already under experiment.
    FeatureConflict { conflict_slug: Option<String> },
    /// The evaluator bucketing did not choose us.
    NotSelected,
    /// We are not being targeted for this experiment.
    NotTargeted,
    /// The user opted-out of experiments before we ever got enrolled to this one.
    ExperimentsOptOut,
    /// The user opted-out of rollouts before we ever got enrolled to this one.
    RolloutsOptOut,

    /// This is a Firefox Labs opt-in and we have not opted-in.
    #[cfg(feature = "stateful")]
    FirefoxLabs,

    /// The experiment is localized but the client's language or a translation is missing.
    #[cfg(feature = "stateful")]
    L10n(NimbusLocalizationError),

    /// This state represents several cases:
    ///
    /// - this is an experiment and the user globally opted out of experiments
    ///   (or the global participation opt-out pre Firefox 145);
    /// - this is a rollout and the user globally opted out of rollouts (or the
    ///   global participation opt-out pre Firefox 145); or
    /// - this experiment or rollout was opted-out of manually by the user while
    ///   not enrolled.
    ///
    /// The global participation opt-out was changed to individual experiments
    /// and rollouts opt-outs in Firefox 145, but separate reasons were not
    /// added until Firefox 153. It is therefore impossible to distinguish what
    /// exactly this state represents and so we must interpet it in the most
    /// strict sense in order to respect user choice.
    #[deprecated]
    OptOut,
}

#[allow(deprecated)]
impl Display for NotEnrolledReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        Display::fmt(
            match self {
                NotEnrolledReason::DifferentAppName => "DifferentAppName",
                NotEnrolledReason::DifferentChannel => "DifferentChannel",
                NotEnrolledReason::EnrollmentsPaused => "EnrollmentsPaused",
                NotEnrolledReason::FeatureConflict { .. } => "FeatureConflict",
                NotEnrolledReason::NotSelected => "NotSelected",
                NotEnrolledReason::NotTargeted => "NotTargeted",
                NotEnrolledReason::ExperimentsOptOut => "ExperimentsOptOut",
                NotEnrolledReason::RolloutsOptOut => "RolloutsOptOut",
                #[cfg(feature = "stateful")]
                NotEnrolledReason::L10n(e) => match e {
                    NimbusLocalizationError::NoClientLanguage => "L10nNoClientLanguage",
                    NimbusLocalizationError::MissingLanguage { .. } => "L10nMissingLanguage",
                    NimbusLocalizationError::InvalidObject => "L10nInvalidObject",
                    NimbusLocalizationError::MissingTranslation { .. } => "L10nMissingEntry",
                },
                #[cfg(feature = "stateful")]
                NotEnrolledReason::FirefoxLabs => "FirefoxLabs",
                NotEnrolledReason::OptOut => "OptOut",
            },
            f,
        )
    }
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct Participation {
    pub in_experiments: bool,
    pub in_rollouts: bool,
}

impl Default for Participation {
    fn default() -> Self {
        Self {
            in_experiments: true,
            in_rollouts: true,
        }
    }
}

// These are types we use internally for managing disqualifications.

// ⚠️ Attention : Changes to this type should be accompanied by a new test  ⚠️
// ⚠️ in `src/stateful/tests/test_enrollment_bw_compat.rs` below, and may require a DB migration. ⚠️
#[derive(Deserialize, Serialize, Debug, Clone, Hash, Eq, PartialEq)]
pub enum DisqualifiedReason {
    /// There was an error.
    Error,
    /// The user opted-out from this experiment.
    OptOut,
    /// The user opted-out from all experiments.
    ExperimentsOptOut,
    // The user opted-out from all rollouts.
    RolloutsOptOut,
    /// The targeting has changed for an experiment.
    NotTargeted,
    /// The bucketing has changed for an experiment.
    NotSelected,
    /// The experiment is localized but the client's language or a translation is missing.
    #[cfg(feature = "stateful")]
    L10n(NimbusLocalizationError),
    /// A pref used in the experiment was set by the user.
    #[cfg(feature = "stateful")]
    PrefUnenrollReason {
        reason: PrefUnenrollReason,
    },
    #[cfg(feature = "stateful")]
    FirefoxLabsOptOut,
}

impl Display for DisqualifiedReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        Display::fmt(
            match self {
                DisqualifiedReason::Error => "Error",
                DisqualifiedReason::OptOut => "OptOut",
                DisqualifiedReason::ExperimentsOptOut => "ExperimentsOptOut",
                DisqualifiedReason::RolloutsOptOut => "ExperimentsOptOut",
                DisqualifiedReason::NotSelected => "NotSelected",
                DisqualifiedReason::NotTargeted => "NotTargeted",
                #[cfg(feature = "stateful")]
                DisqualifiedReason::L10n(e) => match e {
                    NimbusLocalizationError::NoClientLanguage => "L10nNoClientLanguage",
                    NimbusLocalizationError::MissingLanguage { .. } => "L10nMissingLanguage",
                    NimbusLocalizationError::InvalidObject => "L10nInvalidObject",
                    NimbusLocalizationError::MissingTranslation { .. } => "L10nMissingEntry",
                },
                #[cfg(feature = "stateful")]
                DisqualifiedReason::PrefUnenrollReason { reason } => match reason {
                    PrefUnenrollReason::Changed => "PrefChanged",
                    PrefUnenrollReason::FailedToSet => "PrefFailedToSet",
                },
                #[cfg(feature = "stateful")]
                DisqualifiedReason::FirefoxLabsOptOut => "FirefoxLabsOptOut",
            },
            f,
        )
    }
}

impl DisqualifiedReason {
    // TODO(bug 2046987): Unify with Display impl?
    fn for_enrollment_change_event(&self) -> &'static str {
        match self {
            DisqualifiedReason::NotSelected => "bucketing",
            DisqualifiedReason::NotTargeted => "targeting",
            DisqualifiedReason::OptOut => "optout",
            DisqualifiedReason::ExperimentsOptOut => "experiments-opt-out",
            DisqualifiedReason::RolloutsOptOut => "rollouts-opt-out",
            DisqualifiedReason::Error => "error",
            #[cfg(feature = "stateful")]
            DisqualifiedReason::L10n(e) => match e {
                NimbusLocalizationError::NoClientLanguage => "l10n-no-client-language",
                NimbusLocalizationError::MissingLanguage { .. } => "l10n-missing-language",
                NimbusLocalizationError::InvalidObject => "l10n-invalid-object",
                NimbusLocalizationError::MissingTranslation { .. } => "l10n-missing-entry",
            },
            #[cfg(feature = "stateful")]
            DisqualifiedReason::PrefUnenrollReason { reason } => match reason {
                PrefUnenrollReason::Changed => "pref_changed",
                PrefUnenrollReason::FailedToSet => "pref_failed_to_set",
            },
            #[cfg(feature = "stateful")]
            DisqualifiedReason::FirefoxLabsOptOut => "FirefoxLabsOptOut",
        }
    }
}

// The previous state of a Gecko pref before enrollment took place.
// ⚠️ Attention : Changes to this type should be accompanied by a new test  ⚠️
// ⚠️ in `src/stateful/tests/test_enrollment_bw_compat.rs` below, and may require a DB migration. ⚠️
#[derive(Deserialize, Serialize, Debug, Clone, Hash, Eq, PartialEq)]
#[cfg(feature = "stateful")]
pub struct PreviousGeckoPrefState {
    pub original_value: OriginalGeckoPref,
    pub feature_id: String,
    pub variable: String,
}

#[cfg(feature = "stateful")]
impl PreviousGeckoPrefState {
    pub(crate) fn on_revert_all_to_prev_gecko_pref_states(
        prev_gecko_pref_states: &[Self],
        gecko_pref_store: Option<&GeckoPrefStore>,
    ) {
        if let Some(store) = gecko_pref_store {
            let original_values: Vec<_> = prev_gecko_pref_states
                .iter()
                .map(|state| state.original_value.clone())
                .collect();
            store
                .handler
                .set_gecko_prefs_original_values(original_values);
        }
    }

    pub(crate) fn on_partially_revert_to_prev_gecko_pref_states(
        prev_gecko_pref_states: &[Self],
        non_reverting_pref_name: &str,
        gecko_pref_store: Option<&GeckoPrefStore>,
    ) {
        if let Some(store) = gecko_pref_store {
            let qualified_values: Vec<_> = prev_gecko_pref_states
                .iter()
                .filter(|state| state.original_value.pref != non_reverting_pref_name)
                .map(|state| state.original_value.clone())
                .collect();
            store
                .handler
                .set_gecko_prefs_original_values(qualified_values);
        }
    }
}

// Every experiment has an ExperimentEnrollment, even when we aren't enrolled.
// ⚠️ Attention : Changes to this type should be accompanied by a new test  ⚠️
// ⚠️ in `src/stateful/tests/test_enrollment_bw_compat.rs` below, and may require a DB migration. ⚠️
#[derive(Deserialize, Serialize, Debug, Clone, PartialEq, Eq)]
pub struct ExperimentEnrollment {
    pub slug: String,
    pub status: EnrollmentStatus,
}

impl ExperimentEnrollment {
    /// Evaluate an experiment enrollment for an experiment
    /// we are seeing for the first time.
    fn from_new_experiment(
        is_user_participating: bool,
        available_randomization_units: &AvailableRandomizationUnits,
        experiment: &Experiment,
        targeting_helper: &NimbusTargetingHelper,
        out_enrollment_events: &mut Vec<EnrollmentChangeEvent>,
    ) -> Result<Self> {
        // The rollout opt-out does not apply to Firefox Labs, since the user
        // must consent to each opt-in.
        #[cfg(feature = "stateful")]
        if experiment.is_firefox_labs_opt_in {
            return Ok(Self {
                slug: experiment.slug.clone(),
                status: EnrollmentStatus::NotEnrolled {
                    reason: NotEnrolledReason::FirefoxLabs,
                },
            });
        }

        Ok(if !is_user_participating {
            Self {
                slug: experiment.slug.clone(),
                status: EnrollmentStatus::NotEnrolled {
                    reason: if experiment.is_rollout() {
                        NotEnrolledReason::RolloutsOptOut
                    } else {
                        NotEnrolledReason::ExperimentsOptOut
                    },
                },
            }
        } else if experiment.is_enrollment_paused {
            Self {
                slug: experiment.slug.clone(),
                status: EnrollmentStatus::NotEnrolled {
                    reason: NotEnrolledReason::EnrollmentsPaused,
                },
            }
        } else {
            let enrollment =
                evaluate_enrollment(available_randomization_units, experiment, targeting_helper)?;
            debug!(
                "Evaluating experiment slug: {:?} with targeting string: {:?}",
                experiment.slug, experiment.targeting
            );
            debug!(
                "Experiment '{}' is new - enrollment status is {:?}",
                &enrollment.slug, &enrollment
            );
            if matches!(enrollment.status, EnrollmentStatus::Enrolled { .. }) {
                out_enrollment_events.push(enrollment.get_change_event(Some(experiment)))
            }
            enrollment
        })
    }

    /// Force enroll ourselves in an experiment.
    #[cfg_attr(not(feature = "stateful"), allow(unused))]
    pub(crate) fn from_explicit_opt_in(
        experiment: &Experiment,
        branch_slug: &str,
        reason: EnrolledReason,
        language: Option<&str>,
        out_enrollment_events: &mut Vec<EnrollmentChangeEvent>,
    ) -> Result<Self> {
        if !experiment.has_branch(branch_slug) {
            out_enrollment_events.push(EnrollmentChangeEvent {
                experiment_slug: experiment.slug.to_string(),
                branch_slug: branch_slug.to_string(),
                reason: Some("does-not-exist".to_string()),
                change: EnrollmentChangeEventType::EnrollFailed,
                feature_ids: experiment.get_feature_ids(),
                language: None,
            });

            return Err(NimbusError::NoSuchBranch(
                branch_slug.to_owned(),
                experiment.slug.clone(),
            ));
        }

        #[cfg(feature = "stateful")]
        if let Err(e) = validate_experiment_localizations(experiment, branch_slug, language) {
            let reason = DisqualifiedReason::L10n(e).for_enrollment_change_event();
            let event = EnrollmentChangeEvent::new(
                &experiment.slug,
                branch_slug,
                Some(reason),
                EnrollmentChangeEventType::EnrollFailed,
                Some(experiment),
            )
            .with_language(language);
            out_enrollment_events.push(event);
            return Ok(ExperimentEnrollment {
                slug: experiment.slug.as_str().into(),
                status: EnrollmentStatus::Error {
                    reason: reason.into(),
                },
            });
        }

        let enrollment = Self {
            slug: experiment.slug.clone(),
            status: EnrollmentStatus::new_enrolled(reason, branch_slug),
        };
        out_enrollment_events.push(enrollment.get_change_event(Some(experiment)));
        Ok(enrollment)
    }

    /// Update our enrollment to an experiment we have seen before.
    #[allow(clippy::too_many_arguments)]
    fn on_experiment_updated(
        &self,
        is_user_participating: bool,
        available_randomization_units: &AvailableRandomizationUnits,
        updated_experiment: &Experiment,
        targeting_helper: &NimbusTargetingHelper,
        #[cfg(feature = "stateful")] gecko_pref_store: Option<&GeckoPrefStore>,
        out_enrollment_events: &mut Vec<EnrollmentChangeEvent>,
    ) -> Result<Self> {
        #[cfg(feature = "stateful")]
        if updated_experiment.is_firefox_labs_opt_in && !self.status.is_enrolled() {
            return Ok(self.clone());
        }

        // Users can globally opt out of rollouts, but not out of Firefox Labs.
        #[cfg(feature = "stateful")]
        let is_user_participating =
            is_user_participating || updated_experiment.is_firefox_labs_opt_in;

        Ok(match &self.status {
            EnrollmentStatus::NotEnrolled { .. } | EnrollmentStatus::Error { .. } => {
                if !is_user_participating || updated_experiment.is_enrollment_paused {
                    self.clone()
                } else {
                    let updated_enrollment = evaluate_enrollment(
                        available_randomization_units,
                        updated_experiment,
                        targeting_helper,
                    )?;
                    debug!(
                        "Experiment '{}' with enrollment {:?} is now {:?}",
                        &self.slug, &self, updated_enrollment
                    );
                    if matches!(updated_enrollment.status, EnrollmentStatus::Enrolled { .. }) {
                        out_enrollment_events
                            .push(updated_enrollment.get_change_event(Some(updated_experiment)));
                    }
                    updated_enrollment
                }
            }

            EnrollmentStatus::Enrolled { branch, reason, .. } => {
                if !is_user_participating {
                    debug!(
                        "Existing experiment enrollment '{}' is now disqualified (global opt-out)",
                        &self.slug
                    );
                    #[cfg(feature = "stateful")]
                    self.maybe_revert_all_gecko_pref_states(gecko_pref_store);
                    let updated_enrollment =
                        self.disqualify_from_enrolled(if updated_experiment.is_rollout {
                            DisqualifiedReason::RolloutsOptOut
                        } else {
                            DisqualifiedReason::ExperimentsOptOut
                        });
                    out_enrollment_events
                        .push(updated_enrollment.get_change_event(Some(updated_experiment)));
                    updated_enrollment
                } else if !updated_experiment.has_branch(branch) {
                    // The branch we were in disappeared!
                    #[cfg(feature = "stateful")]
                    self.maybe_revert_all_gecko_pref_states(gecko_pref_store);
                    let updated_enrollment =
                        self.disqualify_from_enrolled(DisqualifiedReason::Error);
                    out_enrollment_events
                        .push(updated_enrollment.get_change_event(Some(updated_experiment)));
                    updated_enrollment
                } else if matches!(reason, EnrolledReason::OptIn) {
                    #[cfg(feature = "stateful")]
                    if let Err(e) = validate_experiment_localizations(
                        updated_experiment,
                        branch,
                        targeting_helper.get_language(),
                    ) {
                        self.maybe_revert_all_gecko_pref_states(gecko_pref_store);
                        let updated_enrollment =
                            self.disqualify_from_enrolled(DisqualifiedReason::L10n(e));
                        out_enrollment_events
                            .push(updated_enrollment.get_change_event(Some(updated_experiment)));
                        return Ok(updated_enrollment);
                    }
                    self.clone()
                } else {
                    let evaluated_enrollment = evaluate_enrollment(
                        available_randomization_units,
                        updated_experiment,
                        targeting_helper,
                    )?;

                    #[cfg(feature = "stateful")]
                    if let EnrollmentStatus::Enrolled {
                        prev_gecko_pref_states: Some(prev_gecko_pref_states),
                        ..
                    } = &self.status
                        && self
                            .will_pref_experiment_change(updated_experiment, &evaluated_enrollment)
                    {
                        PreviousGeckoPrefState::on_revert_all_to_prev_gecko_pref_states(
                            prev_gecko_pref_states,
                            gecko_pref_store,
                        );
                    }
                    match evaluated_enrollment.status {
                        EnrollmentStatus::Error { .. } => {
                            let updated_enrollment =
                                self.disqualify_from_enrolled(DisqualifiedReason::Error);
                            out_enrollment_events.push(
                                updated_enrollment.get_change_event(Some(updated_experiment)),
                            );
                            updated_enrollment
                        }
                        EnrollmentStatus::NotEnrolled {
                            reason: NotEnrolledReason::DifferentAppName,
                        }
                        | EnrollmentStatus::NotEnrolled {
                            reason: NotEnrolledReason::DifferentChannel,
                        }
                        | EnrollmentStatus::NotEnrolled {
                            reason: NotEnrolledReason::NotTargeted,
                        } => {
                            debug!(
                                "Existing experiment enrollment '{}' is now disqualified (targeting change)",
                                &self.slug
                            );
                            let updated_enrollment =
                                self.disqualify_from_enrolled(DisqualifiedReason::NotTargeted);
                            out_enrollment_events.push(
                                updated_enrollment.get_change_event(Some(updated_experiment)),
                            );
                            updated_enrollment
                        }
                        EnrollmentStatus::NotEnrolled {
                            reason: NotEnrolledReason::NotSelected,
                        } => {
                            // In the case of a rollout being scaled back, we should be disqualified with NotSelected.
                            //
                            let updated_enrollment =
                                self.disqualify_from_enrolled(DisqualifiedReason::NotSelected);
                            out_enrollment_events.push(
                                updated_enrollment.get_change_event(Some(updated_experiment)),
                            );
                            updated_enrollment
                        }
                        #[cfg(feature = "stateful")]
                        EnrollmentStatus::NotEnrolled {
                            reason: NotEnrolledReason::L10n(e),
                        } => {
                            let updated_enrollment =
                                self.disqualify_from_enrolled(DisqualifiedReason::L10n(e));
                            out_enrollment_events.push(
                                updated_enrollment.get_change_event(Some(updated_experiment)),
                            );
                            updated_enrollment
                        }
                        EnrollmentStatus::NotEnrolled { .. }
                        | EnrollmentStatus::Enrolled { .. }
                        | EnrollmentStatus::Disqualified { .. }
                        | EnrollmentStatus::WasEnrolled { .. } => self.clone(),
                    }
                }
            }
            EnrollmentStatus::Disqualified { branch, reason, .. } => {
                if !is_user_participating {
                    debug!(
                        "Disqualified experiment enrollment '{}' has been reset to not-enrolled (global opt-out)",
                        &self.slug
                    );
                    Self {
                        slug: self.slug.clone(),
                        status: EnrollmentStatus::Disqualified {
                            reason: if updated_experiment.is_rollout {
                                DisqualifiedReason::RolloutsOptOut
                            } else {
                                DisqualifiedReason::ExperimentsOptOut
                            },
                            branch: branch.clone(),
                        },
                    }
                } else if updated_experiment.is_rollout
                    && matches!(
                        reason,
                        DisqualifiedReason::NotSelected
                            | DisqualifiedReason::NotTargeted
                            | DisqualifiedReason::RolloutsOptOut,
                    )
                {
                    let updated_enrollment = evaluate_enrollment(
                        available_randomization_units,
                        updated_experiment,
                        targeting_helper,
                    )?;
                    match updated_enrollment.status {
                        EnrollmentStatus::Enrolled { .. } => {
                            out_enrollment_events.push(
                                updated_enrollment.get_change_event(Some(updated_experiment)),
                            );
                            updated_enrollment
                        }
                        _ => self.clone(),
                    }
                } else {
                    self.clone()
                }
            }
            EnrollmentStatus::WasEnrolled { .. } => self.clone(),
        })
    }

    /// Transition our enrollment to WasEnrolled (Option::Some) or delete it (Option::None)
    /// after an experiment has disappeared from the server.
    ///
    /// If we transitioned to WasEnrolled, our enrollment will be garbage collected
    /// from the database after `PREVIOUS_ENROLLMENTS_GC_TIME`.
    fn on_experiment_ended(
        &self,
        experiment: &Experiment,
        #[cfg(feature = "stateful")] gecko_pref_store: Option<&GeckoPrefStore>,
        out_enrollment_events: &mut Vec<EnrollmentChangeEvent>,
    ) -> Option<Self> {
        debug!(
            "Experiment '{}' vanished while we had enrollment status of {:?}",
            self.slug, self
        );
        let branch = match self.status {
            EnrollmentStatus::Enrolled { ref branch, .. }
            | EnrollmentStatus::Disqualified { ref branch, .. } => branch,
            EnrollmentStatus::NotEnrolled { .. }
            | EnrollmentStatus::WasEnrolled { .. }
            | EnrollmentStatus::Error { .. } => return None, // We were never enrolled anyway, simply delete the enrollment record from the DB.
        };
        #[cfg(feature = "stateful")]
        self.maybe_revert_all_gecko_pref_states(gecko_pref_store);

        let enrollment = Self {
            slug: self.slug.clone(),
            status: EnrollmentStatus::WasEnrolled {
                branch: branch.to_owned(),
                experiment_ended_at: now_secs(),
            },
        };
        out_enrollment_events.push(enrollment.get_change_event(Some(experiment)));
        Some(enrollment)
    }

    /// Force unenroll ourselves from an experiment.
    #[allow(clippy::unnecessary_wraps)]
    #[cfg_attr(not(feature = "stateful"), allow(unused))]
    pub(crate) fn on_explicit_opt_out(
        &self,
        experiment: Option<&Experiment>,
        out_enrollment_events: &mut Vec<EnrollmentChangeEvent>,
        reason: DisqualifiedReason,
        #[cfg(feature = "stateful")] gecko_pref_store: Option<&GeckoPrefStore>,
    ) -> ExperimentEnrollment {
        match self.status {
            EnrollmentStatus::Enrolled { .. } => {
                #[cfg(feature = "stateful")]
                self.maybe_revert_all_gecko_pref_states(gecko_pref_store);

                let enrollment = self.disqualify_from_enrolled(reason);
                out_enrollment_events.push(enrollment.get_change_event(experiment));
                enrollment
            }
            EnrollmentStatus::NotEnrolled { .. }
            | EnrollmentStatus::Disqualified { .. }
            | EnrollmentStatus::WasEnrolled { .. }
            | EnrollmentStatus::Error { .. } => {
                // Nothing to do here.
                self.clone()
            }
        }
    }

    #[cfg(feature = "stateful")]
    pub(crate) fn on_pref_unenroll(
        &self,
        pref_unenroll_reason: PrefUnenrollReason,
        experiment: Option<&Experiment>,
        out_enrollment_events: &mut Vec<EnrollmentChangeEvent>,
    ) -> ExperimentEnrollment {
        match self.status {
            EnrollmentStatus::Enrolled { .. } => {
                let enrollment =
                    self.disqualify_from_enrolled(DisqualifiedReason::PrefUnenrollReason {
                        reason: pref_unenroll_reason,
                    });
                out_enrollment_events.push(enrollment.get_change_event(experiment));
                enrollment
            }
            _ => self.clone(),
        }
    }

    // The previous gecko pref states are only settable on Enrolled experiments
    #[cfg(feature = "stateful")]
    pub(crate) fn on_add_gecko_pref_states(
        &self,
        prev_gecko_pref_states: Vec<PreviousGeckoPrefState>,
    ) -> ExperimentEnrollment {
        let mut next = self.clone();
        if let EnrollmentStatus::Enrolled { reason, branch, .. } = &self.status {
            next.status = EnrollmentStatus::Enrolled {
                prev_gecko_pref_states: Some(prev_gecko_pref_states),
                reason: reason.clone(),
                branch: branch.clone(),
            };
        }
        next
    }

    #[cfg(feature = "stateful")]
    // Used for reverting every pref except the one that changed outside of Nimbus. The pref that changed outside of Nimbus should not be reverted.
    pub(crate) fn maybe_revert_unchanged_gecko_pref_states(
        &self,
        non_reverting_pref_name: &str,
        gecko_pref_store: Option<&GeckoPrefStore>,
    ) {
        if let EnrollmentStatus::Enrolled {
            prev_gecko_pref_states: Some(prev_gecko_pref_states),
            ..
        } = &self.status
        {
            PreviousGeckoPrefState::on_partially_revert_to_prev_gecko_pref_states(
                prev_gecko_pref_states,
                non_reverting_pref_name,
                gecko_pref_store,
            );
        }
    }

    #[cfg(feature = "stateful")]
    // Used for reverting all prefs when an enrollment discontinues and no prefs were changed outside of Nimbus.
    pub(crate) fn maybe_revert_all_gecko_pref_states(
        &self,
        gecko_pref_store: Option<&GeckoPrefStore>,
    ) {
        if let EnrollmentStatus::Enrolled {
            prev_gecko_pref_states: Some(prev_gecko_pref_states),
            ..
        } = &self.status
        {
            PreviousGeckoPrefState::on_revert_all_to_prev_gecko_pref_states(
                prev_gecko_pref_states,
                gecko_pref_store,
            );
        }
    }

    /// Reset identifiers in response to application-level telemetry reset.
    ///
    /// We move any enrolled experiments to the "disqualified" state, since their further
    /// partipation would submit partial data that could skew analysis.
    ///
    #[cfg_attr(not(feature = "stateful"), allow(unused))]
    pub fn reset_telemetry_identifiers(
        &self,
        experiment: Option<&Experiment>,
        out_enrollment_events: &mut Vec<EnrollmentChangeEvent>,
    ) -> Self {
        let updated = match self.status {
            EnrollmentStatus::Enrolled { .. } => {
                if let Some(experiment) = experiment
                    && experiment.is_firefox_labs_opt_in
                {
                    // Firefox Labs is unrelated to telemetry.
                    self.clone()
                } else {
                    let disqualified = self.disqualify_from_enrolled(DisqualifiedReason::OptOut);
                    out_enrollment_events.push(disqualified.get_change_event(experiment));
                    disqualified
                }
            }
            EnrollmentStatus::NotEnrolled { .. }
            | EnrollmentStatus::Disqualified { .. }
            | EnrollmentStatus::WasEnrolled { .. }
            | EnrollmentStatus::Error { .. } => self.clone(),
        };
        ExperimentEnrollment {
            status: updated.status.clone(),
            ..updated
        }
    }

    /// Garbage collect old experiments we've kept a WasEnrolled enrollment from.
    /// Returns Option::None if the enrollment should be nuked from the db.
    fn maybe_garbage_collect(&self) -> Option<Self> {
        if let EnrollmentStatus::WasEnrolled {
            experiment_ended_at,
            ..
        } = self.status
        {
            let time_since_transition = Duration::from_secs(now_secs() - experiment_ended_at);
            if time_since_transition < PREVIOUS_ENROLLMENTS_GC_TIME {
                return Some(self.clone());
            }
        }
        debug!("Garbage collecting enrollment '{}'", self.slug);
        None
    }

    // Create a telemetry event describing the transition
    // to the current enrollment state.
    fn get_change_event(&self, experiment: Option<&Experiment>) -> EnrollmentChangeEvent {
        match &self.status {
            EnrollmentStatus::Enrolled { branch, .. } => EnrollmentChangeEvent::new(
                &self.slug,
                branch,
                None,
                EnrollmentChangeEventType::Enrollment,
                experiment,
            ),
            EnrollmentStatus::WasEnrolled { branch, .. } => EnrollmentChangeEvent::new(
                &self.slug,
                branch,
                None,
                EnrollmentChangeEventType::Unenrollment,
                experiment,
            ),
            EnrollmentStatus::Disqualified { branch, reason, .. } => {
                #[cfg_attr(not(feature = "stateful"), allow(unused_mut))]
                let mut event = EnrollmentChangeEvent::new(
                    &self.slug,
                    branch,
                    Some(reason.for_enrollment_change_event()),
                    EnrollmentChangeEventType::Disqualification,
                    experiment,
                );
                #[cfg(feature = "stateful")]
                if let DisqualifiedReason::L10n(e) = reason {
                    event.language = e.get_language().map(Into::into);
                }
                event
            }
            EnrollmentStatus::NotEnrolled { .. } | EnrollmentStatus::Error { .. } => {
                unreachable!()
            }
        }
    }

    /// If the current state is `Enrolled`, move to `Disqualified` with the given reason.
    fn disqualify_from_enrolled(&self, reason: DisqualifiedReason) -> Self {
        match self.status {
            EnrollmentStatus::Enrolled { ref branch, .. } => ExperimentEnrollment {
                status: EnrollmentStatus::Disqualified {
                    reason,
                    branch: branch.to_owned(),
                },
                ..self.clone()
            },
            EnrollmentStatus::NotEnrolled { .. }
            | EnrollmentStatus::Disqualified { .. }
            | EnrollmentStatus::WasEnrolled { .. }
            | EnrollmentStatus::Error { .. } => self.clone(),
        }
    }

    #[cfg(feature = "stateful")]
    pub(crate) fn will_pref_experiment_change(
        &self,
        updated_experiment: &Experiment,
        updated_enrollment: &ExperimentEnrollment,
    ) -> bool {
        let EnrollmentStatus::Enrolled {
            prev_gecko_pref_states: Some(original_prev_gecko_pref_states),
            branch: original_branch_slug,
            ..
        } = &self.status
        else {
            // Can't change if it isn't a pref experiment
            return false;
        };

        let EnrollmentStatus::Enrolled {
            branch: updated_branch_slug,
            ..
        } = &updated_enrollment.status
        else {
            // If we are no longer going to be enrolled, then a change happened
            return true;
        };

        // Branch changed
        if updated_branch_slug != original_branch_slug {
            return true;
        }

        // Couldn't get a branch, something changed
        let Some(updated_branch) = updated_experiment.get_branch(updated_branch_slug) else {
            return true;
        };

        let original_feature_ids: HashSet<&String> = original_prev_gecko_pref_states
            .iter()
            .map(|state| &state.feature_id)
            .collect();
        let updated_features = updated_branch.get_feature_configs();

        // Amount of features should be the same
        if updated_features.len() != original_feature_ids.len() {
            return true;
        }

        for original_state in original_prev_gecko_pref_states {
            let Some(updated_feature) = updated_features
                .iter()
                .find(|config| config.feature_id == original_state.feature_id)
            else {
                // If original feature isn't present, then something changed
                return true;
            };

            // Property key should still exist in the feature's value map
            if !updated_feature.value.contains_key(&original_state.variable) {
                return true;
            }
        }
        false
    }
}

// ⚠️ Attention : Changes to this type should be accompanied by a new test  ⚠️
// ⚠️ in `src/stateful/tests/test_enrollment_bw_compat.rs` below, and may require a DB migration. ⚠️
#[derive(Deserialize, Serialize, Debug, Clone, Hash, Eq, PartialEq)]
pub enum EnrollmentStatus {
    Enrolled {
        reason: EnrolledReason,
        branch: String,
        #[cfg(feature = "stateful")]
        #[serde(skip_serializing_if = "Option::is_none")]
        prev_gecko_pref_states: Option<Vec<PreviousGeckoPrefState>>,
    },
    NotEnrolled {
        reason: NotEnrolledReason,
    },
    Disqualified {
        reason: DisqualifiedReason,
        branch: String,
    },
    WasEnrolled {
        branch: String,
        experiment_ended_at: u64, // unix timestamp in sec, used to GC old enrollments
    },
    // There was some error opting in.
    Error {
        // Ideally this would be an Error, but then we'd need to make Error
        // serde compatible, which isn't trivial nor desirable.
        reason: String,
    },
}

impl EnrollmentStatus {
    pub fn name(&self) -> String {
        match self {
            EnrollmentStatus::Enrolled { .. } => "Enrolled",
            EnrollmentStatus::NotEnrolled { .. } => "NotEnrolled",
            EnrollmentStatus::Disqualified { .. } => "Disqualified",
            EnrollmentStatus::WasEnrolled { .. } => "WasEnrolled",
            EnrollmentStatus::Error { .. } => "Error",
        }
        .into()
    }

    // Note that for now, we only support a single feature_id per experiment,
    // so this code is expected to shift once we start supporting multiple.
    pub fn new_enrolled(reason: EnrolledReason, branch: &str) -> Self {
        EnrollmentStatus::Enrolled {
            reason,
            branch: branch.to_owned(),
            #[cfg(feature = "stateful")]
            prev_gecko_pref_states: None,
        }
    }

    pub fn is_enrolled(&self) -> bool {
        matches!(self, EnrollmentStatus::Enrolled { .. })
    }

    pub fn is_enrolled_with_reason(&self, expected_reason: EnrolledReason) -> bool {
        matches!(
            self,
            EnrollmentStatus::Enrolled { reason, ..}
            if *reason == expected_reason
        )
    }
}

pub(crate) trait ExperimentMetadata {
    fn get_slug(&self) -> String;

    fn is_rollout(&self) -> bool;
}

pub(crate) struct EnrollmentsEvolver<'a> {
    available_randomization_units: &'a AvailableRandomizationUnits,
    targeting_helper: &'a mut NimbusTargetingHelper,
    coenrolling_feature_ids: &'a HashSet<&'a str>,
}

impl<'a> EnrollmentsEvolver<'a> {
    pub(crate) fn new(
        available_randomization_units: &'a AvailableRandomizationUnits,
        targeting_helper: &'a mut NimbusTargetingHelper,
        coenrolling_feature_ids: &'a HashSet<&str>,
    ) -> Self {
        Self {
            available_randomization_units,
            targeting_helper,
            coenrolling_feature_ids,
        }
    }

    pub(crate) fn evolve_enrollments(
        &mut self,
        participation: Participation,
        prev_experiments: &[Experiment],
        next_experiments: &[Experiment],
        prev_enrollments: &[ExperimentEnrollment],
        #[cfg(feature = "stateful")] gecko_pref_store: Option<&GeckoPrefStore>,
    ) -> Result<(Vec<ExperimentEnrollment>, Vec<EnrollmentChangeEvent>)> {
        let mut enrollments: Vec<ExperimentEnrollment> = Default::default();
        let mut events: Vec<EnrollmentChangeEvent> = Default::default();

        // Do rollouts first.
        // At the moment, we only allow one rollout per feature, so we can re-use the same machinery as experiments
        let (prev_rollouts, ro_enrollments) = filter_experiments_and_enrollments(
            prev_experiments,
            prev_enrollments,
            ExperimentMetadata::is_rollout,
        );
        let next_rollouts = filter_experiments(next_experiments, ExperimentMetadata::is_rollout);

        let (next_ro_enrollments, ro_events) = self.evolve_enrollment_recipes(
            participation.in_rollouts,
            &prev_rollouts,
            &next_rollouts,
            &ro_enrollments,
            #[cfg(feature = "stateful")]
            gecko_pref_store,
        )?;

        enrollments.extend(next_ro_enrollments);
        events.extend(ro_events);

        let ro_slugs: HashSet<String> = ro_enrollments.iter().map(|e| e.slug.clone()).collect();

        // Now we do the experiments.
        // We need to mop up all the enrollments that aren't rollouts (not just belonging to experiments that aren't rollouts)
        // because some of them don't belong to any experiments recipes, and evolve_enrollment_recipes will handle the error
        // states for us.
        let prev_experiments = filter_experiments(prev_experiments, |exp| !exp.is_rollout());
        let next_experiments = filter_experiments(next_experiments, |exp| !exp.is_rollout());
        let prev_enrollments: Vec<ExperimentEnrollment> = prev_enrollments
            .iter()
            .filter(|e| !ro_slugs.contains(&e.slug))
            .map(|e| e.to_owned())
            .collect();

        let (next_exp_enrollments, exp_events) = self.evolve_enrollment_recipes(
            participation.in_experiments,
            &prev_experiments,
            &next_experiments,
            &prev_enrollments,
            #[cfg(feature = "stateful")]
            gecko_pref_store,
        )?;

        enrollments.extend(next_exp_enrollments);
        events.extend(exp_events);

        Ok((enrollments, events))
    }

    /// Evolve and calculate the new set of enrollments, using the
    /// previous and current state of experiments and current enrollments.
    pub(crate) fn evolve_enrollment_recipes(
        &mut self,
        is_user_participating: bool,
        prev_experiments: &[Experiment],
        next_experiments: &[Experiment],
        prev_enrollments: &[ExperimentEnrollment],
        #[cfg(feature = "stateful")] gecko_pref_store: Option<&GeckoPrefStore>,
    ) -> Result<(Vec<ExperimentEnrollment>, Vec<EnrollmentChangeEvent>)> {
        let mut enrollment_events = vec![];
        let prev_experiments_map = map_experiments(prev_experiments);
        let next_experiments_map = map_experiments(next_experiments);
        let prev_enrollments_map = map_enrollments(prev_enrollments);

        // Step 1. Build an initial active_features to keep track of
        // the features that are being experimented upon.
        let mut enrolled_features = HashMap::with_capacity(next_experiments.len());
        let mut coenrolling_features = HashMap::with_capacity(next_experiments.len());

        let mut next_enrollments = Vec::with_capacity(next_experiments.len());

        // Step 2.
        // Evolve the experiments with previous enrollments first (except for
        // those that already have a feature conflict).  While we're doing so,
        // start building up active_features, the map of feature_ids under
        // experiment to EnrolledFeatureConfigs, and next_enrollments.

        for prev_enrollment in prev_enrollments {
            if matches!(
                &prev_enrollment.status,
                EnrollmentStatus::NotEnrolled {
                    reason: NotEnrolledReason::FeatureConflict { conflict_slug },
                }
                if conflict_slug.is_some()
            ) {
                continue;
            }
            let slug = &prev_enrollment.slug;

            let next_enrollment = match self.evolve_enrollment(
                is_user_participating,
                prev_experiments_map.get(slug).copied(),
                next_experiments_map.get(slug).copied(),
                Some(prev_enrollment),
                &mut enrollment_events,
                #[cfg(feature = "stateful")]
                gecko_pref_store,
            ) {
                Ok(enrollment) => enrollment,
                Err(e) => {
                    // It would be a fine thing if we had counters that
                    // collected the number of errors here, and at the
                    // place in this function where enrollments could be
                    // dropped.  We could then send those errors to
                    // telemetry so that they could be monitored (SDK-309)
                    warn!(
                        "{} in evolve_enrollment (with prev_enrollment) returned None; (slug: {}, prev_enrollment: {:?}); ",
                        e, slug, prev_enrollment
                    );
                    None
                }
            };

            #[cfg(feature = "stateful")]
            if let Some(ref enrollment) = next_enrollment.clone() {
                if self.targeting_helper.update_enrollment(enrollment) {
                    debug!("Enrollment updated for {}", enrollment.slug);
                } else {
                    debug!("Enrollment unchanged for {}", enrollment.slug);
                }
            }

            self.reserve_enrolled_features(
                next_enrollment,
                &next_experiments_map,
                &mut enrolled_features,
                &mut coenrolling_features,
                &mut next_enrollments,
            );
        }

        // Step 3. Evolve the remaining enrollments with the previous and
        // next data.
        let next_experiments = sort_experiments_by_published_date(next_experiments);
        for next_experiment in next_experiments {
            let slug = &next_experiment.slug;

            // Check that the feature ids that this experiment needs are available.  If not, then declare
            // the enrollment as NotEnrolled; and we continue to the next
            // experiment.
            // `needed_features_in_use` are the features needed for this experiment, but already in use.
            // If this is not empty, then the experiment is either already enrolled, or cannot be enrolled.
            let needed_features_in_use: Vec<&EnrolledFeatureConfig> = next_experiment
                .get_feature_ids()
                .iter()
                .filter_map(|id| enrolled_features.get(id))
                .collect();
            if !needed_features_in_use.is_empty() {
                let is_our_experiment = needed_features_in_use.iter().any(|f| &f.slug == slug);
                if is_our_experiment {
                    // At least one of these conflicted features are in use by this experiment.
                    // Unless the experiment has changed midflight, all the features will be from
                    // this experiment.
                    assert!(needed_features_in_use.iter().all(|f| &f.slug == slug));
                    // N.B. If this experiment is enrolled already, then we called
                    // evolve_enrollment() on this enrollment and this experiment above.
                } else {
                    // At least one feature needed for this experiment is already in use by another experiment.
                    // Thus, we cannot proceed with an enrollment other than as a `FeatureConflict`.
                    next_enrollments.push(ExperimentEnrollment {
                        slug: slug.clone(),
                        status: EnrollmentStatus::NotEnrolled {
                            reason: NotEnrolledReason::FeatureConflict {
                                conflict_slug: Some(needed_features_in_use[0].slug.clone()),
                            },
                        },
                    });

                    enrollment_events.push(EnrollmentChangeEvent {
                        experiment_slug: slug.clone(),
                        branch_slug: "N/A".to_string(),
                        reason: Some("feature-conflict".to_string()),
                        change: EnrollmentChangeEventType::EnrollFailed,
                        feature_ids: next_experiment.get_feature_ids(),
                        language: None,
                    })
                }
                // Whether it's our experiment or not that is using these features, no further enrollment can
                // happen.
                // Because no change has happened to this experiment's enrollment status, we don't need
                // to log an enrollment event.
                // All we can do is continue to the next experiment.
                continue;
            }

            // If we got here, then the features are not already active.
            // But we evolved all the existing enrollments in step 2,
            // (except the feature conflicted ones)
            // so we should be mindful that we don't evolve them a second time.
            let prev_enrollment = prev_enrollments_map.get(slug).copied();

            if prev_enrollment.is_none()
                || matches!(
                    &prev_enrollment.unwrap().status,
                    EnrollmentStatus::NotEnrolled {
                        reason: NotEnrolledReason::FeatureConflict { conflict_slug }
                    }
                    if conflict_slug.is_some()
                )
            {
                let next_enrollment = match self.evolve_enrollment(
                    is_user_participating,
                    prev_experiments_map.get(slug).copied(),
                    Some(next_experiment),
                    prev_enrollment,
                    &mut enrollment_events,
                    #[cfg(feature = "stateful")]
                    gecko_pref_store,
                ) {
                    Ok(enrollment) => enrollment,
                    Err(e) => {
                        // It would be a fine thing if we had counters that
                        // collected the number of errors here, and at the
                        // place in this function where enrollments could be
                        // dropped.  We could then send those errors to
                        // telemetry so that they could be monitored (SDK-309)
                        warn!(
                            "{} in evolve_enrollment (with no feature conflict) returned None; (slug: {}, prev_enrollment: {:?}); ",
                            e, slug, prev_enrollment
                        );
                        None
                    }
                };

                #[cfg(feature = "stateful")]
                if let Some(ref enrollment) = next_enrollment.clone() {
                    if self.targeting_helper.update_enrollment(enrollment) {
                        debug!("Enrollment updated for {}", enrollment.slug);
                    } else {
                        debug!("Enrollment unchanged for {}", enrollment.slug);
                    }
                }

                self.reserve_enrolled_features(
                    next_enrollment,
                    &next_experiments_map,
                    &mut enrolled_features,
                    &mut coenrolling_features,
                    &mut next_enrollments,
                );
            }
        }

        enrolled_features.extend(coenrolling_features);

        // Check that we generate the enrolled feature map from the new
        // enrollments and new experiments.  Perhaps this should just be an
        // assert.
        let updated_enrolled_features = map_features(
            &next_enrollments,
            &next_experiments_map,
            self.coenrolling_feature_ids,
            self.targeting_helper.get_language(),
        );
        if enrolled_features != updated_enrolled_features {
            Err(NimbusError::InternalError(
                "Next enrollment calculation error",
            ))
        } else {
            Ok((next_enrollments, enrollment_events))
        }
    }

    // Book-keeping method used in evolve_enrollments.
    fn reserve_enrolled_features(
        &self,
        latest_enrollment: Option<ExperimentEnrollment>,
        experiments: &HashMap<String, &Experiment>,
        enrolled_features: &mut HashMap<String, EnrolledFeatureConfig>,
        coenrolling_features: &mut HashMap<String, EnrolledFeatureConfig>,
        enrollments: &mut Vec<ExperimentEnrollment>,
    ) {
        if let Some(enrollment) = latest_enrollment {
            // Now we have an enrollment object!
            // If it's an enrolled enrollment, then get the FeatureConfigs
            // from the experiment and store them in the enrolled_features or coenrolling_features maps.
            for enrolled_feature in get_enrolled_feature_configs(
                &enrollment,
                experiments,
                self.targeting_helper.get_language(),
            ) {
                populate_feature_maps(
                    enrolled_feature,
                    self.coenrolling_feature_ids,
                    enrolled_features,
                    coenrolling_features,
                );
            }
            // Also, record the enrollment for our return value
            enrollments.push(enrollment);
        }
    }

    /// Evolve a single enrollment using the previous and current state of an
    /// experiment and maybe garbage collect at least a subset of invalid
    /// experiments.
    ///
    /// XXX need to verify the exact set of gc-related side-effects and
    /// document them here.
    ///
    /// Returns an Option-wrapped version of the updated enrollment.  None
    /// means that the enrollment has been/should be discarded.
    pub(crate) fn evolve_enrollment(
        &mut self,
        is_user_participating: bool,
        prev_experiment: Option<&Experiment>,
        next_experiment: Option<&Experiment>,
        prev_enrollment: Option<&ExperimentEnrollment>,
        out_enrollment_events: &mut Vec<EnrollmentChangeEvent>, // out param containing the events we'd like to emit to glean.
        #[cfg(feature = "stateful")] gecko_pref_store: Option<&GeckoPrefStore>,
    ) -> Result<Option<ExperimentEnrollment>> {
        let is_already_enrolled = prev_enrollment
            .map(|e| e.status.is_enrolled())
            .unwrap_or_default();

        // XXX This is not pretty, however, we need to re-write the way sticky targeting strings are generated in
        // experimenter. Once https://github.com/mozilla/experimenter/issues/8661 is fixed, we can remove the calculation
        // for `is_already_enrolled` above, the `put` call here and the `put` method declaration, and replace it with
        // let th = self.targeting_helper;
        let targeting_helper = self
            .targeting_helper
            .put("is_already_enrolled", is_already_enrolled);

        Ok(match (prev_experiment, next_experiment, prev_enrollment) {
            // New experiment.
            (None, Some(experiment), None) => Some(ExperimentEnrollment::from_new_experiment(
                is_user_participating,
                self.available_randomization_units,
                experiment,
                &targeting_helper,
                out_enrollment_events,
            )?),
            // Experiment deleted remotely.
            (Some(prev_experiment), None, Some(enrollment)) => enrollment.on_experiment_ended(
                prev_experiment,
                #[cfg(feature = "stateful")]
                gecko_pref_store,
                out_enrollment_events,
            ),
            // Known experiment.
            (Some(_), Some(experiment), Some(enrollment)) => {
                Some(enrollment.on_experiment_updated(
                    is_user_participating,
                    self.available_randomization_units,
                    experiment,
                    &targeting_helper,
                    #[cfg(feature = "stateful")]
                    gecko_pref_store,
                    out_enrollment_events,
                )?)
            }
            (None, None, Some(enrollment)) => enrollment.maybe_garbage_collect(),
            (None, Some(experiment), Some(enrollment)) => {
                if experiment.is_rollout()
                    && matches!(&enrollment.status, EnrollmentStatus::WasEnrolled { .. })
                {
                    Some(ExperimentEnrollment::from_new_experiment(
                        is_user_participating,
                        self.available_randomization_units,
                        experiment,
                        &targeting_helper,
                        out_enrollment_events,
                    )?)
                } else {
                    return Err(NimbusError::InternalError(
                        "New experiment but enrollment already exists.",
                    ));
                }
            }
            (Some(_), None, None) | (Some(_), Some(_), None) => {
                return Err(NimbusError::InternalError(
                    "Experiment in the db did not have an associated enrollment record.",
                ));
            }
            (None, None, None) => {
                return Err(NimbusError::InternalError(
                    "evolve_experiment called with nothing that could evolve or be evolved",
                ));
            }
        })
    }
}

fn map_experiments<E>(experiments: &[E]) -> HashMap<String, &E>
where
    E: ExperimentMetadata + Clone,
{
    let mut map_experiments = HashMap::with_capacity(experiments.len());
    for e in experiments {
        map_experiments.insert(e.get_slug(), e);
    }
    map_experiments
}

pub fn map_enrollments(
    enrollments: &[ExperimentEnrollment],
) -> HashMap<String, &ExperimentEnrollment> {
    let mut map_enrollments = HashMap::with_capacity(enrollments.len());
    for e in enrollments {
        map_enrollments.insert(e.slug.clone(), e);
    }
    map_enrollments
}

pub(crate) fn filter_experiments_and_enrollments<E>(
    experiments: &[E],
    enrollments: &[ExperimentEnrollment],
    filter_fn: fn(&E) -> bool,
) -> (Vec<E>, Vec<ExperimentEnrollment>)
where
    E: ExperimentMetadata + Clone,
{
    let experiments: Vec<E> = filter_experiments(experiments, filter_fn);

    let slugs: HashSet<String> = experiments.iter().map(|e| e.get_slug()).collect();

    let enrollments: Vec<ExperimentEnrollment> = enrollments
        .iter()
        .filter(|e| slugs.contains(&e.slug))
        .map(|e| e.to_owned())
        .collect();

    (experiments, enrollments)
}

fn filter_experiments<E>(experiments: &[E], filter_fn: fn(&E) -> bool) -> Vec<E>
where
    E: ExperimentMetadata + Clone,
{
    experiments
        .iter()
        .filter(|e| filter_fn(e))
        .cloned()
        .collect()
}

pub(crate) fn sort_experiments_by_published_date(experiments: &[Experiment]) -> Vec<&Experiment> {
    let mut experiments: Vec<_> = experiments.iter().collect();
    experiments.sort_by_key(|e| e.published_date);
    experiments
}

/// Take a list of enrollments and a map of experiments, and generate mapping of `feature_id` to
/// `EnrolledFeatureConfig` structs.
fn map_features(
    enrollments: &[ExperimentEnrollment],
    experiments: &HashMap<String, &Experiment>,
    coenrolling_ids: &HashSet<&str>,
    language: Option<&str>,
) -> HashMap<String, EnrolledFeatureConfig> {
    let mut colliding_features = HashMap::with_capacity(enrollments.len());
    let mut coenrolling_features = HashMap::with_capacity(enrollments.len());
    for enrolled_feature_config in enrollments
        .iter()
        .flat_map(|e| get_enrolled_feature_configs(e, experiments, language))
    {
        populate_feature_maps(
            enrolled_feature_config,
            coenrolling_ids,
            &mut colliding_features,
            &mut coenrolling_features,
        );
    }
    colliding_features.extend(coenrolling_features.drain());

    colliding_features
}

pub fn map_features_by_feature_id(
    enrollments: &[ExperimentEnrollment],
    experiments: &[Experiment],
    coenrolling_ids: &HashSet<&str>,
    language: Option<&str>,
) -> HashMap<String, EnrolledFeatureConfig> {
    let (rollouts, ro_enrollments) = filter_experiments_and_enrollments(
        experiments,
        enrollments,
        ExperimentMetadata::is_rollout,
    );
    let (experiments, exp_enrollments) =
        filter_experiments_and_enrollments(experiments, enrollments, |exp| !exp.is_rollout());

    let features_under_rollout = map_features(
        &ro_enrollments,
        &map_experiments(&rollouts),
        coenrolling_ids,
        language,
    );
    let features_under_experiment = map_features(
        &exp_enrollments,
        &map_experiments(&experiments),
        coenrolling_ids,
        language,
    );

    features_under_experiment
        .defaults(&features_under_rollout)
        .unwrap()
}

pub(crate) fn populate_feature_maps(
    enrolled_feature: EnrolledFeatureConfig,
    coenrolling_feature_ids: &HashSet<&str>,
    colliding_features: &mut HashMap<String, EnrolledFeatureConfig>,
    coenrolling_features: &mut HashMap<String, EnrolledFeatureConfig>,
) {
    let feature_id = &enrolled_feature.feature_id;
    if !coenrolling_feature_ids.contains(feature_id.as_str()) {
        // If we're not allowing co-enrollment for this feature, then add it to enrolled_features.
        // We'll use this map to prevent collisions.
        colliding_features.insert(feature_id.clone(), enrolled_feature);
    } else if let Some(existing) = coenrolling_features.get(feature_id) {
        // Otherwise, we'll add to the coenrolling_features map.
        // In this branch, we've enrolled in one experiment already before this one.
        // We take care to merge this one with the existing one.
        let merged = enrolled_feature
            .defaults(existing)
            .expect("A feature config hasn't been able to merge; this is a bug in Nimbus");

        // We change the branch to None, so we don't send exposure events from this feature.
        // This is the subject of the ADR for https://mozilla-hub.atlassian.net/browse/EXP-3630.
        let merged = EnrolledFeatureConfig {
            // We make up the slug by appending. This is only for debugging reasons.
            slug: format!("{}+{}", &existing.slug, &enrolled_feature.slug),
            branch: None,
            ..merged
        };
        coenrolling_features.insert(feature_id.clone(), merged);
    } else {
        // In this branch, this is the first time we've added this feature to the coenrolling_features map.
        coenrolling_features.insert(feature_id.clone(), enrolled_feature);
    }
}

/// Find the translations for the client's language, along with that language.
#[cfg(feature = "stateful")]
fn get_translations<'a>(
    localizations: &'a HashMap<String, HashMap<String, String>>,
    language: Option<&'a str>,
) -> Result<(&'a HashMap<String, String>, &'a str), NimbusLocalizationError> {
    let language = language.ok_or(NimbusLocalizationError::NoClientLanguage)?;
    let translations =
        localizations
            .get(language)
            .ok_or_else(|| NimbusLocalizationError::MissingLanguage {
                language: language.into(),
            })?;
    Ok((translations, language))
}

/// Validate that an experiment's branch can be localized into the requested language.
///
/// Return an error if the client did not provide a language, the language is not supported by
/// the experiment, or a required translation is missing. Return `Ok(())` if the localization is
/// valid or the experiment is not localized.
#[cfg(feature = "stateful")]
pub(crate) fn validate_experiment_localizations(
    experiment: &Experiment,
    branch: &str,
    language: Option<&str>,
) -> Result<(), NimbusLocalizationError> {
    let Some(localizations) = experiment.localizations.as_ref() else {
        return Ok(());
    };

    let (translations, language) = get_translations(localizations, language)?;

    let Some(branch) = experiment.get_branch(branch) else {
        return Ok(());
    };
    for f in branch.get_feature_configs() {
        validate_l10n_in_map(&f.value, translations, language)?;
    }
    Ok(())
}

fn get_enrolled_feature_configs(
    enrollment: &ExperimentEnrollment,
    experiments: &HashMap<String, &Experiment>,
    #[cfg_attr(not(feature = "stateful"), allow(unused))] language: Option<&str>,
) -> Vec<EnrolledFeatureConfig> {
    // If status is not enrolled, then we can leave early.
    let branch_slug = match &enrollment.status {
        EnrollmentStatus::Enrolled { branch, .. } => branch,
        _ => return Vec::new(),
    };

    let experiment_slug = &enrollment.slug;

    let experiment = match experiments.get(experiment_slug).copied() {
        Some(exp) => exp,
        _ => return Vec::new(),
    };

    // Get the branch from the experiment, and then get the feature configs
    // from there.
    let mut branch_features = match &experiment.get_branch(branch_slug) {
        Some(branch) => branch.get_feature_configs(),
        _ => Default::default(),
    };

    branch_features.iter_mut().for_each(|f| {
        json::replace_str_in_map(&mut f.value, SLUG_REPLACEMENT_PATTERN, experiment_slug);
    });

    // If localization fails, return no feature configs so the caller falls
    // back to the default configuration. This can occur when a feature config
    // is requested while a Nimbus update is being applied. We do not unenroll
    // here as unenrollment will be handled by `apply_pending_experiments`.
    #[cfg(feature = "stateful")]
    if let Some(localizations) = &experiment.localizations {
        let Ok((translations, language)) = get_translations(localizations, language) else {
            warn!("Missing client language or translations for {experiment_slug}");
            return Vec::new();
        };

        for f in branch_features.iter_mut() {
            if let Err(e) = replace_l10n_in_map(&mut f.value, translations, language) {
                warn!("l10n substitution failed for {}: {}", experiment_slug, e);
                return Vec::new();
            }
        }
    }

    let branch_feature_ids = &branch_features
        .iter()
        .map(|f| &f.feature_id)
        .collect::<HashSet<_>>();

    // The experiment might have other branches that deal with different features.
    // We don't want them getting involved in other experiments, so we'll make default
    // FeatureConfigs.
    let non_branch_features: Vec<FeatureConfig> = experiment
        .get_feature_ids()
        .into_iter()
        .filter(|feature_id| !branch_feature_ids.contains(feature_id))
        .map(|feature_id| FeatureConfig {
            feature_id,
            ..Default::default()
        })
        .collect();

    // Now we've got the feature configs for all features in this experiment,
    // we can make EnrolledFeatureConfigs with them.
    branch_features
        .iter()
        .chain(non_branch_features.iter())
        .map(|f| EnrolledFeatureConfig {
            feature: f.to_owned(),
            slug: experiment_slug.clone(),
            branch: if !experiment.is_rollout() {
                Some(branch_slug.clone())
            } else {
                None
            },
            feature_id: f.feature_id.clone(),
        })
        .collect()
}

/// Small transitory struct to contain all the information needed to configure a feature with the Feature API.
/// By design, we don't want to store it on the disk. Instead we calculate it from experiments
/// and enrollments.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EnrolledFeatureConfig {
    pub feature: FeatureConfig,
    pub slug: String,
    pub branch: Option<String>,
    pub feature_id: String,
}

impl Defaults for EnrolledFeatureConfig {
    fn defaults(&self, fallback: &Self) -> Result<Self> {
        if self.feature_id != fallback.feature_id {
            // This is unlikely to happen, but if it does it's a bug in Nimbus
            Err(NimbusError::InternalError(
                "Cannot merge enrolled feature configs from different features",
            ))
        } else {
            Ok(Self {
                slug: self.slug.to_owned(),
                feature_id: self.feature_id.to_owned(),
                // Merge the actual feature config.
                feature: self.feature.defaults(&fallback.feature)?,
                // If this is an experiment, then this will be Some(_).
                // The feature is involved in zero or one experiments, and 0 or more rollouts.
                // So we can clone this Option safely.
                branch: self.branch.to_owned(),
            })
        }
    }
}

impl ExperimentMetadata for EnrolledFeatureConfig {
    fn get_slug(&self) -> String {
        self.slug.clone()
    }

    fn is_rollout(&self) -> bool {
        self.branch.is_none()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EnrolledFeature {
    pub slug: String,
    pub branch: Option<String>,
    pub feature_id: String,
}

impl From<&EnrolledFeatureConfig> for EnrolledFeature {
    fn from(value: &EnrolledFeatureConfig) -> Self {
        Self {
            slug: value.slug.clone(),
            branch: value.branch.clone(),
            feature_id: value.feature_id.clone(),
        }
    }
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[cfg_attr(test, derive(Eq, PartialEq))]
pub struct EnrollmentChangeEvent {
    pub experiment_slug: String,
    pub branch_slug: String,
    pub reason: Option<String>,
    pub change: EnrollmentChangeEventType,
    pub feature_ids: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
}

impl EnrollmentChangeEvent {
    pub(crate) fn new(
        slug: &str,
        branch: &str,
        reason: Option<&str>,
        change: EnrollmentChangeEventType,
        experiment: Option<&Experiment>,
    ) -> Self {
        Self {
            experiment_slug: slug.to_owned(),
            branch_slug: branch.to_owned(),
            reason: reason.map(|s| s.to_owned()),
            change,
            feature_ids: experiment.map(|e| e.get_feature_ids()).unwrap_or_default(),
            language: None,
        }
    }

    #[cfg(feature = "stateful")]
    fn with_language(mut self, language: Option<&str>) -> Self {
        self.language = language.map(Into::into);
        self
    }
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub enum EnrollmentChangeEventType {
    Enrollment,
    EnrollFailed,
    Disqualification,
    Unenrollment,
    #[cfg_attr(not(feature = "stateful"), allow(unused))]
    UnenrollFailed,
}

pub(crate) fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("Current date before Unix Epoch.")
        .as_secs()
}
