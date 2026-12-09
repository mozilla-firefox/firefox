/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

use serde_derive::{Deserialize, Serialize};

use crate::EnrollmentStatus;
#[cfg(feature = "stateful")]
use crate::enrollment::DisqualifiedReason;
use crate::enrollment::ExperimentEnrollment;
#[cfg(feature = "stateful")]
pub use crate::enrollment::PreviousGeckoPrefState;
pub use crate::metrics::detail::*;

use crate::enrollment::NotEnrolledReason;
#[derive(Serialize, Deserialize, Clone)]
#[cfg_attr(test, derive(Debug, Default, Eq, PartialEq))]
pub struct EnrollmentStatusExtraDef {
    pub branch: Option<String>,
    pub conflict_slug: Option<String>,
    pub error_string: Option<String>,
    pub reason: Option<String>,
    pub slug: Option<String>,
    pub status: Option<String>,
    #[cfg(not(feature = "stateful"))]
    pub user_id: Option<String>,
    #[cfg(feature = "stateful")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub prev_gecko_pref_states: Option<Vec<PreviousGeckoPrefState>>,
    #[cfg(feature = "stateful")]
    pub language: Option<String>,
}

impl From<ExperimentEnrollment> for EnrollmentStatusExtraDef {
    fn from(enrollment: ExperimentEnrollment) -> Self {
        let mut branch_value: Option<String> = None;
        let mut reason_value: Option<String> = None;
        let mut error_value: Option<String> = None;
        let mut conflict_slug_value: Option<String> = None;
        match &enrollment.status {
            EnrollmentStatus::Enrolled { reason, branch, .. } => {
                branch_value = Some(branch.to_owned());
                reason_value = Some(reason.to_string());
            }
            EnrollmentStatus::Disqualified { reason, branch, .. } => {
                branch_value = Some(branch.to_owned());
                reason_value = Some(reason.to_string());
            }
            EnrollmentStatus::NotEnrolled { reason } => {
                reason_value = Some(reason.to_string());
                if let NotEnrolledReason::FeatureConflict { conflict_slug } = reason {
                    conflict_slug_value = conflict_slug.clone();
                }
            }
            EnrollmentStatus::WasEnrolled { branch, .. } => branch_value = Some(branch.to_owned()),
            EnrollmentStatus::Error { reason } => {
                error_value = Some(reason.to_owned());
            }
        }
        #[cfg(feature = "stateful")]
        let language = match &enrollment.status {
            EnrollmentStatus::Disqualified {
                reason: DisqualifiedReason::L10n(e),
                ..
            }
            | EnrollmentStatus::NotEnrolled {
                reason: NotEnrolledReason::L10n(e),
                ..
            } => e.get_language().map(Into::into),
            _ => None,
        };
        EnrollmentStatusExtraDef {
            branch: branch_value,
            conflict_slug: conflict_slug_value,
            error_string: error_value,
            reason: reason_value,
            slug: Some(enrollment.slug),
            status: Some(enrollment.status.name()),
            #[cfg(not(feature = "stateful"))]
            user_id: None,
            #[cfg(feature = "stateful")]
            prev_gecko_pref_states: None,
            #[cfg(feature = "stateful")]
            language,
        }
    }
}

#[cfg(feature = "stateful")]
mod detail {
    use crate::EnrolledFeature;

    use super::EnrollmentStatusExtraDef;

    #[uniffi::trait_interface]
    pub trait MetricsHandler: Send + Sync {
        fn record_database_load(&self, event: DatabaseLoadExtraDef);

        fn record_database_migration(&self, event: DatabaseMigrationExtraDef);

        fn record_enrollment_statuses(
            &self,
            enrollment_status_extras: Vec<EnrollmentStatusExtraDef>,
        );

        fn record_feature_activation(&self, event: FeatureExposureExtraDef);

        fn record_feature_exposure(&self, event: FeatureExposureExtraDef);

        fn record_malformed_feature_config(&self, event: MalformedFeatureConfigExtraDef);

        fn submit_targeting_context(&self);

        fn record_rollouts_opt_out(&self);

        fn record_studies_opt_out(&self);
    }

    #[derive(Clone)]
    pub struct FeatureExposureExtraDef {
        pub branch: Option<String>,
        pub slug: String,
        pub feature_id: String,
    }

    impl From<EnrolledFeature> for FeatureExposureExtraDef {
        fn from(value: EnrolledFeature) -> Self {
            Self {
                feature_id: value.feature_id,
                branch: value.branch,
                slug: value.slug,
            }
        }
    }

    #[derive(Default)]
    #[cfg_attr(test, derive(Clone, Debug, Eq, PartialEq))]
    pub struct MalformedFeatureConfigExtraDef {
        pub slug: Option<String>,
        pub branch: Option<String>,
        pub feature_id: String,
        pub part: String,
    }

    impl MalformedFeatureConfigExtraDef {
        pub(crate) fn from_feature_and_part(value: EnrolledFeature, part: String) -> Self {
            Self {
                slug: Some(value.slug),
                branch: value.branch,
                feature_id: value.feature_id,
                part,
            }
        }

        pub(crate) fn new(feature_id: String, part: String) -> Self {
            Self {
                feature_id,
                part,
                ..Default::default()
            }
        }
    }

    #[derive(Default)]
    #[cfg_attr(test, derive(Clone, Debug, Eq, PartialEq))]
    pub struct DatabaseLoadExtraDef {
        pub corrupt: Option<bool>,
        pub error: Option<String>,
        pub initial_version: Option<u16>,
        pub migrated_version: Option<u16>,
        pub migration_error: Option<String>,
    }

    #[cfg_attr(test, derive(Clone, Debug, Eq, PartialEq))]
    pub struct DatabaseMigrationExtraDef {
        pub reason: String,
        pub from_version: u16,
        pub to_version: u16,
        pub error: Option<String>,
    }
}

#[cfg(not(feature = "stateful"))]
mod detail {
    use super::EnrollmentStatusExtraDef;

    #[uniffi::trait_interface]
    pub trait MetricsHandler: Send + Sync {
        fn record_enrollment_statuses_v2(
            &self,
            enrollment_status_extras: Vec<EnrollmentStatusExtraDef>,
            nimbus_user_id: Option<String>,
        );
    }
}
