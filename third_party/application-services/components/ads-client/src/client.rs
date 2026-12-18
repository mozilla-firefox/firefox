/* This Source Code Form is subject to the terms of the Mozilla Public
* License, v. 2.0. If a copy of the MPL was not distributed with this
* file, You can obtain one at http://mozilla.org/MPL/2.0/.
*/

use crate::ads::{AdImage, AdImageOrSpoc, AdSpoc, AdTile};
use crate::http_cache::CachePolicy;
use crate::mars::ad_request::{AdPlacementRequest, AdRequestFlags, AdRequestRelevance};
use crate::mars::ad_response::AdResponse;
use crate::mars::error::{RecordClickError, RecordImpressionError, ReportAdError};
use crate::mars::{MARSClient, ReportReason};
use crate::telemetry::{self, ClientOperation};
#[cfg(feature = "stateful")]
use crate::worker::DispatchRequestType;
#[cfg(feature = "stateful")]
use crate::{
    ads::{Ad, PlacementId},
    ads_store::AdsStore,
    client::error::BackgroundWorkerError,
    mars::error::FetchAdsError,
    worker::{self, BackgroundWorker, DispatchRequest},
    MozAdsPlacementRequestWithCount,
};
use context_id::{ContextIDComponent, DefaultContextIdCallback};
use error::RequestAdsError;
use sql_support::open_database;
use std::collections::HashMap;
use std::sync::Arc;
use url::Url;
use uuid::Uuid;

pub(crate) mod builder;
pub(crate) mod error;

const DEFAULT_ROTATION_DAYS: u8 = 3;

pub(crate) struct AdsClient {
    inner: Arc<AdsClientInner>,
    #[cfg(feature = "stateful")]
    worker: BackgroundWorker,
}

pub struct AdsClientInner {
    #[cfg(feature = "stateful")]
    ads_store: Arc<Option<AdsStore>>,
    client: MARSClient,
    context_id_component: ContextIDComponent,
}

impl AdsClient {
    pub(crate) fn new(
        client: MARSClient,
        #[cfg(feature = "stateful")] ads_store: Option<AdsStore>,
    ) -> Self {
        let inner = Arc::new(AdsClientInner::new(
            client,
            #[cfg(feature = "stateful")]
            ads_store,
        ));

        #[cfg(feature = "stateful")]
        let worker = worker::BackgroundWorker::new(inner.clone());
        AdsClient {
            inner,
            #[cfg(feature = "stateful")]
            worker,
        }
    }

    pub(crate) fn clear_cache(&self) -> Result<(), open_database::Error> {
        self.inner.clear_cache()
    }

    #[cfg(test)]
    pub fn get_context_id(&self) -> context_id::ApiResult<String> {
        self.inner.get_context_id()
    }

    pub(crate) fn record_click(
        &self,
        click_url: Url,
        ohttp: Option<bool>,
    ) -> Result<(), RecordClickError> {
        self.inner.record_click(click_url, ohttp)
    }

    pub(crate) fn record_impression(
        &self,
        impression_url: Url,
        ohttp: Option<bool>,
    ) -> Result<(), RecordImpressionError> {
        self.inner.record_impression(impression_url, ohttp)
    }

    pub(crate) fn report_ad(
        &self,
        report_url: Url,
        reason: ReportReason,
        ohttp: Option<bool>,
    ) -> Result<(), ReportAdError> {
        self.inner.report_ad(report_url, reason, ohttp)
    }

    pub(crate) fn request_image_ads(
        &self,
        ad_placement_requests: Vec<AdPlacementRequest>,
        request_options: Option<AdsRequestOptionOverride>,
    ) -> Result<HashMap<String, AdImage>, RequestAdsError> {
        self.inner
            .request_image_ads(ad_placement_requests, request_options)
    }

    pub(crate) fn request_spoc_ads(
        &self,
        ad_placement_requests: Vec<AdPlacementRequest>,
        request_options: Option<AdsRequestOptionOverride>,
    ) -> Result<HashMap<String, Vec<AdSpoc>>, RequestAdsError> {
        self.inner
            .request_spoc_ads(ad_placement_requests, request_options)
    }

    pub(crate) fn request_tile_ads(
        &self,
        ad_placement_requests: Vec<AdPlacementRequest>,
        request_options: Option<AdsRequestOptionOverride>,
    ) -> Result<HashMap<String, AdTile>, RequestAdsError> {
        self.inner
            .request_tile_ads(ad_placement_requests, request_options)
    }

    pub(crate) fn request_spoc_or_image_ads(
        &self,
        ad_placement_requests: Vec<AdPlacementRequest>,
        request_options: Option<AdsRequestOptionOverride>,
    ) -> Result<HashMap<String, Vec<AdImageOrSpoc>>, RequestAdsError> {
        self.inner
            .request_spoc_or_image_ads(ad_placement_requests, request_options)
    }

    pub(crate) fn shutdown(&self) {
        self.inner.shutdown();
    }

    pub(crate) fn set_request_options(&self, new_options: impl Into<AdsRequestOptionOverride>) {
        self.inner.set_request_options(new_options.into());
    }

    #[cfg(feature = "stateful")]
    #[expect(
        dead_code,
        reason = "`prefetch_ads_dispatch` will be called when FFI function layer is added"
    )]
    pub fn prefetch_ads_dispatch(
        &self,
        ad_requests: Vec<MozAdsPlacementRequestWithCount>,
    ) -> Result<(), BackgroundWorkerError> {
        self.worker.dispatch(DispatchRequest::new(
            DispatchRequestType::RequestAds {
                ad_requests: ad_requests.into_iter().map(|x| (&x).into()).collect(),
            },
            None,
        ))?;
        Ok(())
    }

    #[cfg(feature = "stateful")]
    #[expect(
        dead_code,
        reason = "`get_stored_ads` will be called when FFI function layer is added"
    )]
    pub fn get_stored_ads(&self, placement_id: &PlacementId) -> Option<Vec<Ad>> {
        self.inner.get_stored_ads(placement_id)
    }

    #[cfg(test)]
    fn request_ads(
        &self,
        placements: Vec<AdPlacementRequest>,
        request_options: AdsRequestOptionOverride,
    ) -> Result<AdResponse, RequestAdsError> {
        self.inner.request_ads(placements, request_options)
    }
}

impl AdsClientInner {
    pub(crate) fn new(
        client: MARSClient,
        #[cfg(feature = "stateful")] ads_store: Option<AdsStore>,
    ) -> Self {
        let context_id_component = ContextIDComponent::new(
            &Uuid::new_v4().to_string(),
            0,
            cfg!(test),
            Box::new(DefaultContextIdCallback),
        );

        telemetry::record_client_operation(ClientOperation::New);
        Self {
            #[cfg(feature = "stateful")]
            ads_store: Arc::new(ads_store),
            client,
            context_id_component,
        }
    }

    pub(crate) fn clear_cache(&self) -> Result<(), open_database::Error> {
        self.client.clear_cache()
    }

    #[cfg(feature = "stateful")]
    pub fn store_ads(&self, ads: HashMap<PlacementId, Vec<Ad>>) -> Result<(), FetchAdsError> {
        if let Some(ads_store) = self.ads_store.as_ref() {
            ads_store.store_ads(ads)?;
            Ok(())
        } else {
            Err(FetchAdsError::SqliteShutdown)
        }
    }

    #[cfg(feature = "stateful")]
    pub fn get_stored_ads(&self, placement_id: &PlacementId) -> Option<Vec<Ad>> {
        let Some(ads_store) = self.ads_store.as_ref() else {
            // TODO: Telemetry should be added here for the database being shut down.
            return None;
        };

        ads_store.lookup(placement_id).unwrap_or({
            // TODO: Telemetry should return an error here (eg: some internal sqlite error)
            None
        })
    }

    pub(crate) fn get_context_id(&self) -> context_id::ApiResult<String> {
        self.context_id_component.request(DEFAULT_ROTATION_DAYS)
    }

    pub(crate) fn record_click(
        &self,
        click_url: Url,
        ohttp: Option<bool>,
    ) -> Result<(), RecordClickError> {
        // TODO: Re-enable cache invalidation behind a Nimbus experiment.
        // The mobile team has requested this be temporarily disabled.
        // let mut click_url = click_url.clone();
        // if let Some(request_hash) = RequestHash::pop_from_url(&mut click_url) {
        //     let _ = self.client.invalidate_cache_by_hash(&request_hash);
        // }
        self.client
            .record_click(click_url, ohttp)
            .inspect_err(|e| {
                telemetry::record_client_error(ClientOperation::RecordClick, e);
            })
            .inspect(|_| {
                telemetry::record_client_operation(ClientOperation::RecordClick);
            })
    }

    pub(crate) fn record_impression(
        &self,
        impression_url: Url,
        ohttp: Option<bool>,
    ) -> Result<(), RecordImpressionError> {
        // TODO: Re-enable cache invalidation behind a Nimbus experiment.
        // The mobile team has requested this be temporarily disabled.
        // let mut impression_url = impression_url.clone();
        // if let Some(request_hash) = RequestHash::pop_from_url(&mut impression_url) {
        //     let _ = self.client.invalidate_cache_by_hash(&request_hash);
        // }

        // TODO: Add count call with _cap_key for impression capping logic
        let impression_url = if let Some((_, _cap_key)) = impression_url
            .query_pairs()
            .find(|(key, _)| key == "cap_key")
        {
            let mut new_url = impression_url.clone();
            new_url
                .query_pairs_mut()
                .clear()
                .extend_pairs(
                    impression_url
                        .query_pairs()
                        .collect::<Vec<_>>()
                        .iter()
                        .filter(|(key, _)| key != "cap_key"),
                )
                .finish();
            new_url
        } else {
            impression_url
        };

        self.client
            .record_impression(impression_url, ohttp)
            .inspect_err(|e| {
                telemetry::record_client_error(ClientOperation::RecordImpression, e);
            })
            .inspect(|_| {
                telemetry::record_client_operation(ClientOperation::RecordImpression);
            })
    }

    pub(crate) fn report_ad(
        &self,
        report_url: Url,
        reason: ReportReason,
        ohttp: Option<bool>,
    ) -> Result<(), ReportAdError> {
        self.client
            .report_ad(report_url, reason, ohttp)
            .inspect_err(|e| {
                telemetry::record_client_error(ClientOperation::ReportAd, e);
            })
            .inspect(|_| {
                telemetry::record_client_operation(ClientOperation::ReportAd);
            })
    }

    /// Ad fetching function designed to be run in the background.
    /// It can fetch and store ads of any type (handled with `Ad` enum), storing them
    /// in client's AdStore structure (to be fetched later, by a different function).
    #[cfg(feature = "stateful")]
    pub(crate) fn prefetch_ads_request(
        &self,
        ad_placement_requests: Vec<AdPlacementRequest>,
        request_options: AdsRequestOptionOverride,
    ) -> Result<(), RequestAdsError> {
        let response = self
            .request_ads(ad_placement_requests, request_options)
            .inspect_err(|e| {
                telemetry::record_client_error(ClientOperation::RequestAds, e);
            })?;
        telemetry::record_client_operation(ClientOperation::RequestAds);

        // Extract ads, and convert the raw Strings into PlacementIds.
        let ads = response
            .data
            .into_iter()
            .map(|(k, v)| (k.into(), v))
            .collect();

        // Stores the ads in the ad store.
        // TODO: All synchronous ad requests will need to work this way- prefetch, get from the store.
        self.store_ads(ads)?;

        Ok(())
    }

    // relevance is not implemented for image ads, using an empty HashMap.
    pub(crate) fn request_image_ads(
        &self,
        ad_placement_requests: Vec<AdPlacementRequest>,
        request_options: Option<AdsRequestOptionOverride>,
    ) -> Result<HashMap<String, AdImage>, RequestAdsError> {
        // Strip relevance. Explicitly set to empty by using Some().
        // Only tiles requests, or generic requests (which may include tiles), can include relevance.
        let mut request_options = request_options.unwrap_or_default();
        request_options.relevance = Some(HashMap::new());

        let response = self
            .request_ads(ad_placement_requests, request_options)
            .inspect_err(|e| {
                telemetry::record_client_error(ClientOperation::RequestAds, e);
            })?;
        telemetry::record_client_operation(ClientOperation::RequestAds);
        Ok(response.take_first::<AdImage>())
    }

    // relevance is not implemented for spocs, using an empty HashMap.
    pub(crate) fn request_spoc_ads(
        &self,
        ad_placement_requests: Vec<AdPlacementRequest>,
        request_options: Option<AdsRequestOptionOverride>,
    ) -> Result<HashMap<String, Vec<AdSpoc>>, RequestAdsError> {
        // Strip relevance. Explicitly set to empty by using Some().
        // Only tiles requests, or generic requests (which may include tiles), can include relevance.
        let mut request_options = request_options.unwrap_or_default();
        request_options.relevance = Some(HashMap::new());

        let result = self.request_ads(ad_placement_requests, request_options);
        result
            .inspect_err(|e| {
                telemetry::record_client_error(ClientOperation::RequestAds, e);
            })
            .map(|response| {
                telemetry::record_client_operation(ClientOperation::RequestAds);
                response.into_kind::<AdSpoc>()
            })
    }

    // Sometimes, spoc array requests can return multiple types of ads for specific placements.
    // This allows both types to be returned without error (as instances of the enum `AdImageOrSpoc`)
    // TODO: This, as well as the other synchronous functions, are to be deprecated
    // when the stateful client rework is complete.
    pub(crate) fn request_spoc_or_image_ads(
        &self,
        ad_placement_requests: Vec<AdPlacementRequest>,
        request_options: Option<AdsRequestOptionOverride>,
    ) -> Result<HashMap<String, Vec<AdImageOrSpoc>>, RequestAdsError> {
        // Strip relevance. Explicitly set to empty by using Some().
        // Only tiles requests, or generic requests (which may include tiles), can include relevance.
        let mut request_options = request_options.unwrap_or_default();
        request_options.relevance = Some(HashMap::new());

        let result = self.request_ads(ad_placement_requests, request_options);
        result
            .inspect_err(|e| {
                telemetry::record_client_error(ClientOperation::RequestAds, e);
            })
            .map(|response| {
                telemetry::record_client_operation(ClientOperation::RequestAds);
                response.into_kind::<AdImageOrSpoc>()
            })
    }

    pub(crate) fn request_tile_ads(
        &self,
        ad_placement_requests: Vec<AdPlacementRequest>,
        request_options: Option<AdsRequestOptionOverride>,
    ) -> Result<HashMap<String, AdTile>, RequestAdsError> {
        // Relevance is not stripped for tile ads.
        let request_options = request_options.unwrap_or_default();

        let result = self.request_ads(ad_placement_requests, request_options);
        result
            .inspect_err(|e| {
                telemetry::record_client_error(ClientOperation::RequestAds, e);
            })
            .map(|response| {
                telemetry::record_client_operation(ClientOperation::RequestAds);
                response.take_first::<AdTile>()
            })
    }

    pub(crate) fn shutdown(&self) {
        telemetry::uninstall();

        #[cfg(feature = "stateful")]
        if let Some(ads_store) = self.ads_store.as_ref() {
            ads_store.shutdown_db();
        }

        self.client.shutdown_db();
    }

    pub(crate) fn set_request_options(&self, new_options: AdsRequestOptionOverride) {
        self.client.set_request_options(new_options);
    }

    fn request_ads(
        &self,
        placements: Vec<AdPlacementRequest>,
        request_options: AdsRequestOptionOverride,
    ) -> Result<AdResponse, RequestAdsError> {
        // Fetch context_id and pass it through.
        // It may later be omitted in `fetch_ads` if a relevance scoring is also passed.
        let context_id = self.get_context_id()?;
        let (mut response, request_hash) =
            self.client
                .fetch_ads(context_id, request_options, placements)?;
        response.enrich_callbacks(&request_hash);
        Ok(response)
    }
}

/// Common request options to MARS.
/// If new fields are added, their defaults should be explicitly considered,
/// and an explicit implementation should be created if needed.
#[derive(Clone, Default, Debug, PartialEq)]
pub struct AdsRequestOptions {
    pub flags: AdRequestFlags,
    pub cache_policy: CachePolicy,
    pub ohttp: bool,
    pub blocks: Vec<String>,
    pub relevance: AdRequestRelevance,
    pub supports_redirect_ads: bool,
}

/// Client level reusable set options for requests.
/// They allow overriding of any fields set in `AdsRequestOptions`.
#[derive(Clone, Default, Debug, PartialEq)]
pub struct AdsRequestOptionOverride {
    pub flags: Option<AdRequestFlags>,
    pub cache_policy: Option<CachePolicy>,
    pub ohttp: Option<bool>,
    pub blocks: Option<Vec<String>>,
    pub relevance: Option<AdRequestRelevance>,
    pub supports_redirect_ads: Option<bool>,
}

impl AdsRequestOptions {
    pub fn apply(&mut self, patch: AdsRequestOptionOverride) -> &mut AdsRequestOptions {
        *self = AdsRequestOptions {
            flags: patch.flags.unwrap_or(self.flags.clone()),
            cache_policy: patch.cache_policy.unwrap_or(self.cache_policy),
            ohttp: patch.ohttp.unwrap_or(self.ohttp),
            blocks: patch.blocks.unwrap_or(self.blocks.clone()),
            relevance: patch.relevance.unwrap_or(self.relevance.clone()),
            supports_redirect_ads: patch
                .supports_redirect_ads
                .unwrap_or(self.supports_redirect_ads),
        };

        self
    }
}

#[cfg(test)]
mod tests {

    use crate::{
        mars::Environment,
        test_utils::{
            get_example_happy_image_response, get_example_happy_spoc_response,
            get_example_happy_uatile_response, make_happy_placement_requests, memory_http_cache,
        },
    };

    use super::builder::AdsClientBuilder;
    use super::*;
    #[cfg(feature = "stateful")]
    use crate::test_utils::memory_ads_store;

    fn test_client() -> AdsClient {
        AdsClientBuilder::default()
            .environment(Environment::Test)
            .build()
    }

    fn new_with_mars_client(client: MARSClient) -> AdsClient {
        let inner = Arc::new(AdsClientInner {
            #[cfg(feature = "stateful")]
            ads_store: Arc::new(Some(memory_ads_store())),
            client,
            context_id_component: ContextIDComponent::new(
                &Uuid::new_v4().to_string(),
                0,
                false,
                Box::new(DefaultContextIdCallback),
            ),
        });
        AdsClient {
            inner: inner.clone(),
            #[cfg(feature = "stateful")]
            worker: worker::BackgroundWorker::new(inner.clone()),
        }
    }

    #[test]
    fn test_get_context_id() {
        let client = test_client();
        let context_id = client.get_context_id().unwrap();
        assert!(!context_id.is_empty());
    }

    #[test]
    fn test_request_image_ads_happy() {
        viaduct_dev::init_backend_dev();

        let expected_response = get_example_happy_image_response();
        let m = mockito::mock("POST", "/ads")
            .with_status(200)
            .with_header("content-type", "application/json")
            .with_body(serde_json::to_string(&expected_response.data).unwrap())
            .create();

        let mars_client =
            MARSClient::new(Environment::Test, None, None, AdsRequestOptions::default());
        let ads_client = new_with_mars_client(mars_client);

        let result = ads_client.request_image_ads(make_happy_placement_requests(), None);
        assert!(result.is_ok());
        m.assert();
    }

    #[test]
    fn test_request_spocs_happy() {
        viaduct_dev::init_backend_dev();

        let expected_response = get_example_happy_spoc_response();
        let m = mockito::mock("POST", "/ads")
            .with_status(200)
            .with_header("content-type", "application/json")
            .with_body(serde_json::to_string(&expected_response.data).unwrap())
            .create();

        let mars_client =
            MARSClient::new(Environment::Test, None, None, AdsRequestOptions::default());
        let ads_client = new_with_mars_client(mars_client);

        let result = ads_client.request_spoc_ads(make_happy_placement_requests(), None);
        assert!(result.is_ok());
        m.assert();
    }

    #[test]
    fn test_request_tiles_happy() {
        viaduct_dev::init_backend_dev();

        let expected_response = get_example_happy_uatile_response();
        let m = mockito::mock("POST", "/ads")
            .with_status(200)
            .with_header("content-type", "application/json")
            .with_body(serde_json::to_string(&expected_response.data).unwrap())
            .create();

        let mars_client =
            MARSClient::new(Environment::Test, None, None, AdsRequestOptions::default());
        let ads_client = new_with_mars_client(mars_client);

        let result = ads_client.request_tile_ads(make_happy_placement_requests(), None);
        assert!(result.is_ok());
        m.assert();
    }

    #[test]
    fn test_context_id_is_sent_to_mars() {
        viaduct_dev::init_backend_dev();

        let client = test_client();

        // The client generates its own context id, so read it back first and
        // assert that exactly that value reaches the wire.
        let context_id = client.get_context_id().unwrap();
        assert!(Uuid::parse_str(&context_id).is_ok());

        let expected_response = get_example_happy_image_response();
        let m = mockito::mock("POST", "/ads")
            .match_body(mockito::Matcher::PartialJsonString(format!(
                r#"{{"context_id":"{context_id}"}}"#
            )))
            .with_status(200)
            .with_header("content-type", "application/json")
            .with_body(serde_json::to_string(&expected_response.data).unwrap())
            .create();

        let result = client.request_image_ads(make_happy_placement_requests(), None);
        assert!(result.is_ok());
        m.assert();
    }

    #[test]
    fn test_context_id_is_not_sent_to_mars_when_relevance_is_set() {
        viaduct_dev::init_backend_dev();

        let client = test_client();

        // Matcher::Json compares the whole body, ignoring key order, so any
        // extra key such as context_id makes the request go unmatched.
        // This test will fail if any new fields that are not empty are added to the request.  This is intentional.
        // Any new fields must be considered along side relevence scores.
        let expected_response = get_example_happy_uatile_response();
        let m: mockito::Mock = mockito::mock("POST", "/ads")
            .match_body(mockito::Matcher::Json(serde_json::json!({
                "placements": serde_json::to_value(make_happy_placement_requests()).unwrap(),
                "relevance": {"sports": 0.8},
            })))
            .with_status(200)
            .with_header("content-type", "application/json")
            .with_body(serde_json::to_string(&expected_response.data).unwrap())
            .create();

        let result = client.request_tile_ads(
            make_happy_placement_requests(),
            Some(AdsRequestOptionOverride {
                relevance: HashMap::from([("sports".to_string(), 0.8)]).into(),
                ..Default::default()
            }),
        );
        assert!(result.is_ok());
        m.assert();
    }

    #[test]
    fn test_record_impression_removes_cap_key() {
        viaduct_dev::init_backend_dev();
        let mars_client =
            MARSClient::new(Environment::Test, None, None, AdsRequestOptions::default());
        let ads_client = new_with_mars_client(mars_client);

        let base_url = mockito::server_url();
        let path_and_query = "/impression?kept=example";
        let callback_url = Url::parse(&format!("{}{}", base_url, path_and_query)).unwrap();

        let mock = mockito::mock("GET", path_and_query)
            .with_status(200)
            .create();

        ads_client.record_impression(callback_url, None).unwrap();

        mock.assert();

        let callback_url_with_cap_key =
            Url::parse(&format!("{}{}&cap_key=test", base_url, path_and_query)).unwrap();
        ads_client
            .record_impression(callback_url_with_cap_key, None)
            .unwrap();

        mock.expect(2).assert();
    }

    #[test]
    #[ignore = "Cache invalidation temporarily disabled - will be re-enabled behind Nimbus experiment"]
    fn test_record_click_invalidates_cache() {
        viaduct_dev::init_backend_dev();
        let cache = memory_http_cache();
        let mars_client = MARSClient::new(
            Environment::Test,
            Some(cache),
            None,
            AdsRequestOptions::default(),
        );
        let ads_client = new_with_mars_client(mars_client);

        let response = get_example_happy_image_response();

        let m1 = mockito::mock("POST", "/ads")
            .with_status(200)
            .with_header("content-type", "application/json")
            .with_body(serde_json::to_string(&response.data).unwrap())
            .expect(2) // we expect 2 requests to the server, one for the initial ad request and one after for the cache invalidation request
            .create();

        let response = ads_client
            .request_image_ads(make_happy_placement_requests(), None)
            .unwrap();
        let callback_url = response.values().next().unwrap().callbacks.click.clone();

        let m2 = mockito::mock("GET", callback_url.path())
            .with_status(200)
            .create();

        ads_client
            .request_image_ads(make_happy_placement_requests(), None)
            .unwrap();

        ads_client.record_click(callback_url, None).unwrap();

        ads_client
            .request_ads(
                make_happy_placement_requests(),
                AdsRequestOptionOverride::default(),
            )
            .unwrap();

        m1.assert();
        m2.assert();
    }

    /// Currently this only tests for `blocks` and `flags`.
    /// Tests that `AdsRequestOptions` values are sent as expected:
    /// 1. The client-set values are used if no per-request options are passed.
    /// 2. Those values can be changed by a setting.
    /// 3. Manual override per-request to new values is possible.
    /// 4. Manual override 'negatively' (eg: removing blocks) is possible. (eg: the fields are not included in the request)
    /// 5. Manual overriding on a per-field basis is possible in all such cases.
    #[test]
    fn test_default_settings_are_sent_to_mars() {
        viaduct_dev::init_backend_dev();
        let cache = memory_http_cache();
        let mars_client = MARSClient::new(
            Environment::Test,
            Some(cache),
            None,
            AdsRequestOptions {
                blocks: vec!["test_block_0".to_string()],
                flags: HashMap::from_iter([("test_flag_0".to_owned(), true)]),
                relevance: HashMap::from_iter([("sports".to_owned(), 0.8)]),
                ..Default::default()
            },
        );

        let client = new_with_mars_client(mars_client);
        let context_id = client.get_context_id().unwrap();

        // Closure to quickly generate mock mockito test with certain expected results.
        let mockito_adder =
            |blocks: Vec<String>, flags: HashMap<String, bool>, relevance: HashMap<String, f64>| {
                // Matcher::Json compares the whole body, ignoring key order, so any
                // extra key such as context_id makes the request go unmatched.
                // This test will fail if any new fields that are not empty are added to the request.  This is intentional.
                // Any new fields must be considered along side relevence scores.
                let expected_response = get_example_happy_uatile_response();

                let mut body = serde_json::json!({
                    "placements": serde_json::to_value(make_happy_placement_requests()).unwrap()
                });
                if !blocks.is_empty() {
                    body["blocks"] = blocks.into();
                }
                if !flags.is_empty() {
                    body["flags"] = serde_json::to_value(flags).unwrap();
                }
                if !relevance.is_empty() {
                    body["relevance"] = serde_json::to_value(relevance).unwrap();
                } else {
                    // If relevance is not passed, we need to pass context id (we expect one or the other).
                    body["context_id"] = serde_json::to_value(context_id.clone()).unwrap();
                }

                let m: mockito::Mock = mockito::mock("POST", "/ads")
                    .match_body(mockito::Matcher::Json(body))
                    .with_status(200)
                    .with_header("content-type", "application/json")
                    .with_body(serde_json::to_string(&expected_response.data).unwrap())
                    .create();
                m
            };

        // Confirm default `test_block_0` from initialization is successfully passed.
        // Expected default settings: `test_block_0`, `test_flag_0`, `sports`:0.8
        let m = mockito_adder(
            vec!["test_block_0".to_string()],
            HashMap::from_iter([("test_flag_0".to_owned(), true)]),
            HashMap::from_iter([("sports".to_owned(), 0.8)]),
        );
        let result = client.request_tile_ads(make_happy_placement_requests(), None);
        assert!(result.is_ok());
        m.assert();
        drop(m);
        client.clear_cache().unwrap();

        // Sets default settings.
        // Expected default settings: `test_block_1`, `test_flag_1`, `sports`:0.7
        client.set_request_options(AdsRequestOptionOverride {
            flags: Some(HashMap::from_iter([("test_flag_1".to_owned(), true)])),
            blocks: Some(vec!["test_block_1".to_string()]),
            relevance: Some(HashMap::from_iter([("sports".to_owned(), 0.7)])),
            ..Default::default()
        });
        let m = mockito_adder(
            vec!["test_block_1".to_string()],
            HashMap::from_iter([("test_flag_1".to_owned(), true)]),
            HashMap::from_iter([("sports".to_owned(), 0.7)]),
        );
        let result = client.request_tile_ads(make_happy_placement_requests(), None);
        assert!(result.is_ok());
        m.assert();
        drop(m);
        client.clear_cache().unwrap();

        // Test again, but with only patching `blocks`` (non-passed fields should not change)
        // Expected default settings: `test_block_2`, `test_flag_1`, `sports`:0.7
        client.set_request_options(AdsRequestOptionOverride {
            blocks: Some(vec!["test_block_2".to_string()]),
            ..Default::default()
        });
        let m = mockito_adder(
            vec!["test_block_2".to_string()],
            HashMap::from_iter([("test_flag_1".to_owned(), true)]),
            HashMap::from_iter([("sports".to_owned(), 0.7)]),
        );
        let result = client.request_tile_ads(make_happy_placement_requests(), None);
        assert!(result.is_ok());
        m.assert();
        drop(m);
        client.clear_cache().unwrap();

        // Test again, but with manually overridden fields.
        // Expected default settings: `test_block_2` (overridden to `test_block_3`), `test_flag_1` (overridden to `test_flag_3`), `sports`: 0.7 (overridden to `sports`: 0.6)
        let m = mockito_adder(
            vec!["test_block_3".to_string()],
            HashMap::from_iter([("test_flag_3".to_owned(), true)]),
            HashMap::from_iter([("sports".to_owned(), 0.6)]),
        );
        let result = client.request_tile_ads(
            make_happy_placement_requests(),
            Some(AdsRequestOptionOverride {
                blocks: Some(vec!["test_block_3".to_string()]),
                flags: Some(HashMap::from_iter([("test_flag_3".to_owned(), true)])),
                relevance: Some(HashMap::from_iter([("sports".to_owned(), 0.6)])),
                ..Default::default()
            }),
        );
        assert!(result.is_ok());
        m.assert();
        drop(m);
        client.clear_cache().unwrap();

        // Test again, but with `blocks` overridden but `flags` and `relevance`` not overridden.
        // `flags` will still have `test_flag_1` (the last *set* value- `test_flag_3` was an override).
        // Expected default settings: `test_block_2` (overridden to `test_block_4`), `test_flag_1`, `sports`: 0.7
        let m = mockito_adder(
            vec!["test_block_4".to_string()],
            HashMap::from_iter([("test_flag_1".to_owned(), true)]),
            HashMap::from_iter([("sports".to_owned(), 0.7)]),
        );
        let result = client.request_tile_ads(
            make_happy_placement_requests(),
            Some(AdsRequestOptionOverride {
                blocks: Some(vec!["test_block_4".to_string()]),
                ..Default::default()
            }),
        );
        assert!(result.is_ok());
        m.assert();
        drop(m);
        client.clear_cache().unwrap();

        // Manual 'removal' of passed fields over an existing default works, too.
        // (eg: the fields are not included in the request by setting them to their empty, 'true default' values)
        let m = mockito_adder(vec![], HashMap::new(), HashMap::new());
        let result = client.request_tile_ads(
            make_happy_placement_requests(),
            Some(AdsRequestOptionOverride {
                blocks: Some(vec![]),
                flags: Some(HashMap::new()),
                relevance: Some(HashMap::new()),
                ..Default::default()
            }),
        );
        assert!(result.is_ok());
        m.assert();
        drop(m);
        client.clear_cache().unwrap();
    }

    /// Checks ohttp setting for callback requests.
    #[test]
    fn test_default_ohttp_for_callback_requests_are_sent_to_mars() {
        viaduct_dev::init_backend_dev();
        let cache = memory_http_cache();
        let mars_client = MARSClient::new(
            Environment::Test,
            Some(cache),
            None,
            AdsRequestOptions {
                ohttp: true,
                ..Default::default()
            },
        );

        let client = new_with_mars_client(mars_client);

        // Other tests exist for handling validity of OHTTP request.
        // No channel is created, so the OHTTP requests will fail. This test is for whether `ohttp` is enabled.
        // We only check whether the preflight was called, not whether the request succeeded or not.
        let mock_preflight_builder: mockito::Mock = mockito::mock("GET", "/ads-preflight")
            .with_status(200)
            .with_header("content-type", "application/json")
            .with_body(r#"{"geo_location": "US-CA", "normalized_ua": "Firefox/140.0"}"#);
        let test_url = Url::parse(&mockito::server_url())
            .unwrap()
            .join("test")
            .unwrap();

        // Tests for each of record_click, record_impression, report_ad.
        // Does not check for request success, only for whether prefetch is called.
        let test_with = |ohttp: Option<bool>, hits: usize| {
            let mock_preflight_builder_with_bounds = mock_preflight_builder
                .clone()
                .expect_at_most(hits)
                .expect_at_least(hits);

            let m_preflight = mock_preflight_builder_with_bounds.clone().create();
            let _ = client.report_ad(test_url.clone(), ReportReason::Inappropriate, ohttp);
            m_preflight.assert();
            drop(m_preflight);
            client.clear_cache().unwrap();

            let m_preflight = mock_preflight_builder_with_bounds.clone().create();
            let _ = client.record_click(test_url.clone(), ohttp);
            m_preflight.assert();
            drop(m_preflight);
            client.clear_cache().unwrap();

            let m_preflight = mock_preflight_builder_with_bounds.clone().create();
            let _ = client.record_impression(test_url.clone(), ohttp);
            m_preflight.assert();
            drop(m_preflight);
            client.clear_cache().unwrap();
        };

        // `ohttp` is set to 'true'.
        test_with(None, 1);
        test_with(Some(false), 0);

        client.set_request_options(AdsRequestOptionOverride {
            ohttp: Some(false),
            ..Default::default()
        });

        // `ohttp` is set to 'false'.
        test_with(None, 0);
        test_with(Some(true), 1);
    }

    // Currently, relevance is only a desired field to be passed for tiles.
    // We do not currently support passing this for images or spocs.
    // As a result, we explicitly remove any passed relevance field by overriding them.
    // Thus, no matter where relevance is set (either passed in or set as a default), it should not make it to the request stage.
    #[test]
    fn test_relevance_only_on_tile() {
        viaduct_dev::init_backend_dev();
        // `relevance` is passed here as a default setting, so that every result should include it.
        let mars_client = MARSClient::new(
            Environment::Test,
            None,
            None,
            AdsRequestOptions {
                relevance: HashMap::from_iter([("sports".to_owned(), 0.8)]),
                ..Default::default()
            },
        );
        let client = new_with_mars_client(mars_client);

        let context_id = client.get_context_id().unwrap();

        // In addition, we create a patch that would overwrite the default settings with a new relevance.
        // That way, we are blocking relevance from getting through in both cases.
        let relevance_patch = Some(AdsRequestOptionOverride {
            relevance: Some(HashMap::from_iter([("sports".to_owned(), 0.8)])),
            ..Default::default()
        });

        // Closure to quickly generate mock mockito test with certain expected results.
        let mockito_adder = |relevance: HashMap<String, f64>, expected_response: AdResponse| {
            let mut body = serde_json::json!({
                "placements": serde_json::to_value(make_happy_placement_requests()).unwrap()
            });
            if !relevance.is_empty() {
                body["relevance"] = serde_json::to_value(relevance).unwrap();
            } else {
                // If relevance is not passed, we need to pass context id (we expect one or the other).
                body["context_id"] = serde_json::to_value(context_id.clone()).unwrap();
            }

            let m: mockito::Mock = mockito::mock("POST", "/ads")
                .match_body(mockito::Matcher::Json(body))
                .with_status(200)
                .with_header("content-type", "application/json")
                .with_body(serde_json::to_string(&expected_response.data).unwrap())
                .create();
            m
        };

        // Tiles call can successfully pass relevance
        let m = mockito_adder(
            HashMap::from_iter([("sports".to_owned(), 0.8)]),
            get_example_happy_uatile_response(),
        );
        let result =
            client.request_tile_ads(make_happy_placement_requests(), relevance_patch.clone());
        assert!(result.is_ok());
        m.assert();
        drop(m);
        client.clear_cache().unwrap();

        // Images call does not pass relevance, when previously set.
        let m = mockito_adder(HashMap::new(), get_example_happy_image_response());
        let result = client.request_image_ads(make_happy_placement_requests(), None);
        assert!(result.is_ok());
        m.assert();
        drop(m);
        client.clear_cache().unwrap();

        // Images call does not pass relevance, even if it's explicitly included.
        let m = mockito_adder(HashMap::new(), get_example_happy_image_response());
        let result =
            client.request_image_ads(make_happy_placement_requests(), relevance_patch.clone());
        assert!(result.is_ok());
        m.assert();
        drop(m);
        client.clear_cache().unwrap();

        // Spocs call does not pass relevance, even if it's explicitly included.
        let m = mockito_adder(HashMap::new(), get_example_happy_spoc_response());
        let result =
            client.request_spoc_ads(make_happy_placement_requests(), relevance_patch.clone());
        assert!(result.is_ok());
        m.assert();
        drop(m);
        client.clear_cache().unwrap();

        // spocs_or_image call does not pass relevance, even if it's explicitly included.
        let m = mockito_adder(HashMap::new(), get_example_happy_spoc_response());
        let result = client
            .request_spoc_or_image_ads(make_happy_placement_requests(), relevance_patch.clone());
        assert!(result.is_ok());
        m.assert();
        drop(m);
        client.clear_cache().unwrap();
    }
}
