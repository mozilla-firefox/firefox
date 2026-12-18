/* This Source Code Form is subject to the terms of the Mozilla Public
* License, v. 2.0. If a copy of the MPL was not distributed with this
* file, You can obtain one at http://mozilla.org/MPL/2.0/.
*/

use crate::client::error::ComponentError;
use error_support::{ErrorHandling, ExpectedFailure, GetErrorHandling};

pub type AdsClientApiResult<T> = Result<T, MozAdsClientApiError>;

/// The error every ads client method can throw.
#[derive(Debug, thiserror::Error, uniffi::Error)]
pub enum MozAdsClientApiError {
    #[error("Something unexpected occurred.")]
    Other { reason: String },
}

impl GetErrorHandling for ComponentError {
    type ExternalError = MozAdsClientApiError;

    fn get_error_handling(&self) -> ErrorHandling<Self::ExternalError> {
        let handling = ErrorHandling::convert(MozAdsClientApiError::Other {
            reason: self.to_string(),
        });
        // As `viaduct::handle_error` does: count expected failures, report the rest.
        match self.expected_failure() {
            Some(failure) => {
                failure.increment("ads-client");
                handling.log_warning()
            }
            None => handling.report_error(self.report_class()),
        }
    }
}

impl ComponentError {
    /// The failure in this error that happens without any bug of ours, as
    /// `viaduct::handle_error` counts them: a network failure or timeout.
    fn expected_failure(&self) -> Option<ExpectedFailure> {
        let error: &(dyn std::error::Error + 'static) = self;
        std::iter::successors(Some(error), |&error| error.source()).find_map(|error| {
            match error.downcast_ref()? {
                viaduct::ViaductError::NetworkError(_) => Some(ExpectedFailure::Network),
                viaduct::ViaductError::NetworkTimeoutError => Some(ExpectedFailure::NetworkTimeout),
                _ => None,
            }
        })
    }

    /// The name error-support reports this error under.
    fn report_class(&self) -> &'static str {
        match self {
            #[cfg(feature = "stateful")]
            Self::BackgroundWorker(_) => "ads-client-background-worker",
            Self::ClearCache(_) => "ads-client-clear-cache",
            Self::RecordClick(_) => "ads-client-record-click",
            Self::RecordImpression(_) => "ads-client-record-impression",
            Self::ReportAd(_) => "ads-client-report-ad",
            Self::RequestAds(_) => "ads-client-request-ads",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::client::error::RequestAdsError;
    use crate::mars::error::{FetchAdsError, RecordClickError};
    use viaduct::ViaductError;

    fn request_ads(error: ViaductError) -> ComponentError {
        ComponentError::RequestAds(RequestAdsError::FetchAds(FetchAdsError::Request(error)))
    }

    #[test]
    fn test_report_class_names_the_operation() {
        assert_eq!(
            request_ads(ViaductError::NonTlsUrl).report_class(),
            "ads-client-request-ads"
        );
        assert_eq!(
            ComponentError::ClearCache(sql_support::open_database::Error::Shutdown).report_class(),
            "ads-client-clear-cache"
        );
    }

    #[test]
    fn test_network_failures_are_expected() {
        assert!(matches!(
            request_ads(ViaductError::NetworkError("offline".into())).expected_failure(),
            Some(ExpectedFailure::Network)
        ));
        let timeout = ComponentError::RecordClick(RecordClickError::CallbackRequest(
            ViaductError::NetworkTimeoutError.into(),
        ));
        assert!(matches!(
            timeout.expected_failure(),
            Some(ExpectedFailure::NetworkTimeout)
        ));
        assert!(request_ads(ViaductError::NonTlsUrl)
            .expected_failure()
            .is_none());
    }
}
