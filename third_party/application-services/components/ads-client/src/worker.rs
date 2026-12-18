/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

use url::Url;

use crate::{
    client::{
        error::{BackgroundWorkerError, ComponentError},
        AdsClientInner, AdsRequestOptionOverride,
    },
    mars::{ad_request::AdPlacementRequest, ReportReason},
    request::RequestQueue,
};
use std::{collections::HashSet, sync::Arc, thread::JoinHandle};

pub const ADS_CLIENT_WORKER_THREAD_NAME: &str = "ads-client.worker";

pub struct BackgroundWorker {
    // Worker thread is not needed to be accessed, but the handle needs to be held by the structure.
    // If None, no worker thread is present, and attempts to write to the request queue will be rejected
    // (because no consumer of the request queue will exist)
    thread_handle: Option<JoinHandle<()>>,
    request_queue: RequestQueue,
}

impl BackgroundWorker {
    // Create a new worker to handle fire-and-forget requests.
    pub fn new(inner_client: Arc<AdsClientInner>) -> BackgroundWorker {
        let request_queue = RequestQueue::new();
        let worker_request_queue = request_queue.clone();

        // Attempt to spawn a background worker thread to handle requests.
        // If it fails, all fields of `BackgroundWorker` will be populated with None, and an error will be logged.
        let Some(worker_thread) = std::thread::Builder::new()
            .name(ADS_CLIENT_WORKER_THREAD_NAME.to_owned())
            .spawn(move || worker(&inner_client, &worker_request_queue)).inspect_err(|err| {
                // TODO: Replace this log with telemetry.
                error_support::error!("Failed to create ads-client worker thread `{ADS_CLIENT_WORKER_THREAD_NAME}` with: {err}");
            }).ok()
        else {
            return BackgroundWorker { thread_handle: None, request_queue }
        };

        BackgroundWorker {
            thread_handle: Some(worker_thread),
            request_queue,
        }
    }

    pub fn new_empty() -> BackgroundWorker {
        BackgroundWorker {
            thread_handle: None,
            request_queue: RequestQueue::new(),
        }
    }

    // Add to the background worker's queue a request. It may be queued or batched, depending on the request.
    pub fn dispatch(&self, request: DispatchRequest) -> Result<(), BackgroundWorkerError> {
        if self.thread_handle.is_some() {
            self.request_queue.push_request(request);
            Ok(())
        } else {
            Err(BackgroundWorkerError::Closed)
        }
    }
}

// Endless worker for background thread that synchronously run tasks in the order provided by the RequestQueue.
fn worker(inner_client: &Arc<AdsClientInner>, request_queue: &RequestQueue) {
    loop {
        let available = request_queue.wait_available(None);
        if available {
            if let Some(request) = request_queue.next() {
                // TODO: Request should be logged via telemetry here.
                if let Err(e) = request.handle_request(Arc::clone(inner_client)) {
                    error_support::warn!("ads-client background request failed: {e}");
                }
            }
        }
    }
}

// Request dispatch structure carrying:
// - a request type (and all related fields, such as the placements for ad requests)
// - any option overrides provided by the dispatch (eg: any flags passed with that particular request)
#[derive(Clone, Debug, PartialEq)]
pub struct DispatchRequest {
    request_type: DispatchRequestType,
    option_overrides: AdsRequestOptionOverride,
}

// Request dispatch enum for passing different instructions to the background worker thread.
// `RequestAds` are prefetch mechanisms that query and load data into the local cache.
#[derive(Clone, Debug, PartialEq)]
pub enum DispatchRequestType {
    RecordClick {
        url: Url,
    },
    RecordImpression {
        url: Url,
    },
    ReportAd {
        url: Url,
        reason: ReportReason,
    },
    RequestAds {
        ad_requests: HashSet<AdPlacementRequest>,
    },
}

impl DispatchRequest {
    pub fn new(
        request_type: DispatchRequestType,
        option_overrides: Option<AdsRequestOptionOverride>,
    ) -> DispatchRequest {
        DispatchRequest {
            request_type,
            option_overrides: option_overrides.unwrap_or_default(),
        }
    }

    // Runs a dispatched command synchronously in it's thread, using the default options of the ads client, overridden with any options passed to the request.
    // The dispatched command calls the corresponding `AdsClient` synchronous method, meaning that behavior between the two is shared.
    pub fn handle_request(
        self,
        ads_client_inner: Arc<AdsClientInner>,
    ) -> Result<(), ComponentError> {
        match self.request_type {
            DispatchRequestType::RecordClick { url } => {
                ads_client_inner.record_click(url, self.option_overrides.ohttp)?
            }
            DispatchRequestType::ReportAd { url, reason } => {
                ads_client_inner.report_ad(url, reason, self.option_overrides.ohttp)?
            }
            DispatchRequestType::RecordImpression { url } => {
                ads_client_inner.record_impression(url, self.option_overrides.ohttp)?
            }
            DispatchRequestType::RequestAds { ad_requests } => {
                ads_client_inner.prefetch_ads_request(
                    ad_requests.into_iter().collect(),
                    self.option_overrides,
                )?;
            }
        }
        Ok(())
    }
}
