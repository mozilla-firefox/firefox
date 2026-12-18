/* This Source Code Form is subject to the terms of the Mozilla Public
* License, v. 2.0. If a copy of the MPL was not distributed with this
* file, You can obtain one at http://mozilla.org/MPL/2.0/.
*/

pub(crate) mod ad_request;
pub(crate) mod ad_response;
pub(crate) mod environment;
pub(crate) mod error;
mod preflight;
pub(crate) mod report_reason;
mod transport;

pub(crate) use environment::Environment;
use parking_lot::RwLock;
pub(crate) use report_reason::ReportReason;
use sql_support::open_database;

use self::{
    ad_request::{AdPlacementRequest, AdRequest},
    ad_response::AdResponse,
    error::{
        CallbackRequestError, FetchAdsError, RecordClickError, RecordImpressionError, ReportAdError,
    },
    preflight::PreflightRequest,
    transport::MARSTransport,
};
use crate::{
    client::{AdsRequestOptionOverride, AdsRequestOptions},
    http_cache::{HttpCache, RequestHash},
    mars::ad_request::CallbackBody,
    non_empty_string::NonEmptyString,
    CachePolicy,
};
use url::Url;
use viaduct::{Headers, Request};

pub(crate) struct MARSClient {
    environment: Environment,
    transport: MARSTransport,
    user_agent: Option<NonEmptyString>,
    request_options: RwLock<AdsRequestOptions>,
}

impl MARSClient {
    pub(crate) fn new(
        environment: Environment,
        http_cache: Option<HttpCache>,
        user_agent: Option<NonEmptyString>,
        request_options: AdsRequestOptions,
    ) -> Self {
        Self {
            environment,
            transport: MARSTransport::new(http_cache),
            user_agent,
            request_options: RwLock::new(request_options),
        }
    }

    pub fn set_request_options(&self, new_options: AdsRequestOptionOverride) {
        self.request_options.write().apply(new_options);
    }

    pub(crate) fn clear_cache(&self) -> Result<(), open_database::Error> {
        self.transport.clear_cache()
    }

    pub(crate) fn fetch_ads(
        &self,
        context_id: String,
        patch_options: AdsRequestOptionOverride,
        placements: Vec<AdPlacementRequest>,
    ) -> Result<(AdResponse, RequestHash), FetchAdsError> {
        // A patch is applied to the stored `AdsRequestOptions` struct (getting the default settings with any request-specific settings applied overtop).
        // Get a temporary lock on settings- long enough to clone.
        let mut request_options = self.request_options.read().clone();
        request_options.apply(patch_options);

        // Remove context id if relevance is passed (both can and should not be sent to MARS in the same request).
        let context_id = if request_options.relevance.is_empty() {
            Some(context_id)
        } else {
            None
        };

        let mut ad_request = AdRequest::try_new(
            request_options.blocks,
            context_id,
            self.environment.clone(),
            request_options.flags,
            request_options.ohttp,
            placements,
            request_options.relevance,
            request_options.supports_redirect_ads,
        )?;
        let request_hash = RequestHash::new(&ad_request);

        if request_options.ohttp {
            ad_request.headers.extend(self.preflight_headers()?);
        }

        let response = self.transport.send(
            ad_request,
            &request_options.cache_policy,
            request_options.ohttp,
        )?;
        let ads: AdResponse = response.json()?;
        Ok((ads, request_hash))
    }

    #[expect(
        dead_code,
        reason = "cache invalidation on click is off until a Nimbus experiment re-enables it"
    )]
    pub(crate) fn invalidate_cache_by_hash(
        &self,
        request_hash: &RequestHash,
    ) -> Result<(), open_database::Error> {
        self.transport.invalidate_cache_by_hash(request_hash)
    }

    pub(crate) fn record_click(
        &self,
        callback: Url,
        ohttp: Option<bool>,
    ) -> Result<(), RecordClickError> {
        Ok(self.make_callback(callback, ohttp)?)
    }

    pub(crate) fn record_impression(
        &self,
        callback: Url,
        ohttp: Option<bool>,
    ) -> Result<(), RecordImpressionError> {
        Ok(self.make_callback(callback, ohttp)?)
    }

    pub(crate) fn report_ad(
        &self,
        mut callback: Url,
        reason: ReportReason,
        ohttp: Option<bool>,
    ) -> Result<(), ReportAdError> {
        callback
            .query_pairs_mut()
            .append_pair("reason", reason.as_str());
        if let Some(user_comment) = reason.into_user_comment() {
            Ok(self.make_callback_with_body(callback, CallbackBody { user_comment }, ohttp)?)
        } else {
            Ok(self.make_callback(callback, ohttp)?)
        }
    }

    pub(crate) fn shutdown_db(&self) {
        self.transport.shutdown_db();
    }

    fn preflight_headers(&self) -> Result<Headers, CallbackRequestError> {
        self.fetch_preflight()?
            .into_headers(self.user_agent.as_ref())
    }

    fn fetch_preflight(&self) -> Result<preflight::PreflightResponse, CallbackRequestError> {
        let response = self.transport.send(
            PreflightRequest(self.environment.clone().into_url("ads-preflight")),
            &CachePolicy::CacheFirst { ttl: None },
            false,
        )?;
        Ok(response.json()?)
    }

    fn make_callback(
        &self,
        callback: Url,
        ohttp: Option<bool>,
    ) -> Result<(), CallbackRequestError> {
        self.make_callback_request(Request::get(callback), ohttp)
    }

    fn make_callback_with_body(
        &self,
        callback: Url,
        body: CallbackBody,
        ohttp: Option<bool>,
    ) -> Result<(), CallbackRequestError> {
        self.make_callback_request(Request::post(callback).json(&body), ohttp)
    }

    fn make_callback_request(
        &self,
        mut request: Request,
        ohttp: Option<bool>,
    ) -> Result<(), CallbackRequestError> {
        // An `ohttp` patch is applied to the stored `AdsRequestOptions`.
        // Get a temporary lock on settings- long enough to clone.
        let default_ohttp = self.request_options.read().ohttp;
        let ohttp = ohttp.unwrap_or(default_ohttp);
        if ohttp {
            request.headers.extend(self.preflight_headers()?);
        }
        self.transport.fire(request, ohttp).map_err(Into::into)
    }
}

#[cfg(test)]
mod tests {

    use std::collections::HashMap;

    use super::*;
    use crate::test_utils::{
        get_example_happy_image_response, make_happy_placement_requests, memory_http_cache,
        TEST_CONTEXT_ID,
    };
    use mockito::mock;

    fn make_test_client(http_cache: Option<HttpCache>) -> MARSClient {
        MARSClient::new(
            Environment::Test,
            http_cache,
            None,
            AdsRequestOptions::default(),
        )
    }

    #[test]
    fn test_record_impression_with_valid_url_should_succeed() {
        viaduct_dev::init_backend_dev();
        let m = mock("GET", "/impression_callback_url")
            .with_status(200)
            .create();
        let client = make_test_client(None);
        let url = Url::parse(&format!(
            "{}/impression_callback_url",
            &mockito::server_url()
        ))
        .unwrap();
        let result = client.record_impression(url, None);
        assert!(result.is_ok());
        m.assert();
    }

    #[test]
    fn test_record_click_with_valid_url_should_succeed() {
        viaduct_dev::init_backend_dev();
        let m = mock("GET", "/click_callback_url").with_status(200).create();

        let client = make_test_client(None);
        let url = Url::parse(&format!("{}/click_callback_url", &mockito::server_url())).unwrap();
        let result = client.record_click(url, None);
        assert!(result.is_ok());
        m.assert();
    }

    #[test]
    fn test_report_ad_with_valid_url_should_succeed() {
        viaduct_dev::init_backend_dev();
        let m = mock("GET", "/report_ad_callback_url")
            .match_query(mockito::Matcher::UrlEncoded(
                "reason".into(),
                "not_interested".into(),
            ))
            .with_status(200)
            .create();

        let client = make_test_client(None);
        let url = Url::parse(&format!(
            "{}/report_ad_callback_url",
            &mockito::server_url()
        ))
        .unwrap();
        let result = client.report_ad(url, ReportReason::NotInterested, None);
        assert!(result.is_ok());
        m.assert();
    }

    #[test]
    fn test_report_ad_with_valid_url_and_user_comment_should_succeed() {
        viaduct_dev::init_backend_dev();
        let user_comment = "I'm in this photo and I don't like it".to_string();

        let m = mock("POST", "/report_ad_callback_url")
            .match_query(mockito::Matcher::UrlEncoded(
                "reason".into(),
                "other".into(),
            ))
            .match_body(mockito::Matcher::Json(
                serde_json::to_value(&CallbackBody {
                    user_comment: user_comment.clone(),
                })
                .unwrap(),
            ))
            .with_status(200)
            .create();

        let client = make_test_client(None);
        let url = Url::parse(&format!(
            "{}/report_ad_callback_url",
            &mockito::server_url()
        ))
        .unwrap();
        let result = client.report_ad(url, ReportReason::Other(user_comment.clone()), None);
        assert!(result.is_ok());
        m.assert();
    }

    #[test]
    fn test_fetch_ads_success() {
        viaduct_dev::init_backend_dev();
        let expected_response = get_example_happy_image_response();

        let m = mock("POST", "/ads")
            .match_header("content-type", "application/json")
            .with_status(200)
            .with_header("content-type", "application/json")
            .with_body(serde_json::to_string(&expected_response.data).unwrap())
            .create();

        let client = make_test_client(None);

        let result = client.fetch_ads(
            TEST_CONTEXT_ID.to_string(),
            AdsRequestOptionOverride::default(),
            make_happy_placement_requests(),
        );
        assert!(result.is_ok());
        let (response, _request_hash) = result.unwrap();
        assert_eq!(expected_response, response);
        m.assert();
    }

    #[test]
    fn test_fetch_ads_cache_hit_skips_network() {
        viaduct_dev::init_backend_dev();
        let expected = get_example_happy_image_response();
        let m = mock("POST", "/ads")
            .with_status(200)
            .with_header("content-type", "application/json")
            .with_body(serde_json::to_string(&expected.data).unwrap())
            .expect(1) // only first request goes to network
            .create();

        let cache = memory_http_cache();
        let client = make_test_client(Some(cache));

        // First call should be a miss then warm the cache
        let (response1, _) = client
            .fetch_ads(
                TEST_CONTEXT_ID.to_string(),
                AdsRequestOptionOverride::default(),
                make_happy_placement_requests(),
            )
            .unwrap();
        assert_eq!(response1, expected);

        // Second call should be a hit
        let (response2, _) = client
            .fetch_ads(
                TEST_CONTEXT_ID.to_string(),
                AdsRequestOptionOverride::default(),
                make_happy_placement_requests(),
            )
            .unwrap();
        assert_eq!(response2, expected);
        m.assert();
    }

    #[test]
    fn test_record_click_makes_callback_request() {
        viaduct_dev::init_backend_dev();
        let cache = memory_http_cache();

        let client = make_test_client(Some(cache));
        let callback_url = Url::parse(&format!("{}/click", mockito::server_url())).unwrap();

        let m = mock("GET", "/click").with_status(200).create();

        let result = client.record_click(callback_url, None);
        assert!(result.is_ok());
        m.assert();
    }

    #[test]
    fn test_record_impression_makes_callback_request() {
        viaduct_dev::init_backend_dev();
        let cache = memory_http_cache();

        let client = make_test_client(Some(cache));
        let callback_url = Url::parse(&format!("{}/impression", mockito::server_url())).unwrap();

        let m = mock("GET", "/impression").with_status(200).create();

        let result = client.record_impression(callback_url, None);
        assert!(result.is_ok());
        m.assert();
    }

    #[test]
    fn test_patching_request_options() {
        let mut options = AdsRequestOptions::default();
        let mut expected = AdsRequestOptions {
            flags: HashMap::new(),
            ohttp: false,
            cache_policy: CachePolicy::CacheFirst { ttl: None },
            blocks: vec![],
            relevance: HashMap::new(),
            supports_redirect_ads: false,
        };
        assert_eq!(options, expected);

        // Options can be changed.
        expected.blocks = vec!["test_block_0".to_string()];
        options.apply(AdsRequestOptionOverride {
            blocks: Some(vec!["test_block_0".to_owned()]),
            ..Default::default()
        });
        assert_eq!(options, expected);

        // Changing an option doesn't reset others.
        expected.ohttp = true;
        options.apply(AdsRequestOptionOverride {
            ohttp: Some(true),
            ..Default::default()
        });
        assert_eq!(options, expected);
    }
}
