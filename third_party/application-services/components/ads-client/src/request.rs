/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

use crate::worker::DispatchRequest;
use parking_lot::{Condvar, Mutex};
use std::{collections::VecDeque, sync::Arc, time::Duration};

// Structure for storing and queuing and storing `DispatchRequest`s sent to background worker.
#[derive(Clone)]
pub struct RequestQueue {
    // If the `inner` mutex is locked to add data to the queue, the ready_cond must be notified after data is added.
    queue: Arc<Mutex<VecDeque<DispatchRequest>>>,

    // Condvar is updated if new data is queued to be retrievable by `next()`. Can be waited with: `wait_available`
    ready_cond: Arc<Condvar>,
}

impl Default for RequestQueue {
    fn default() -> Self {
        Self::new()
    }
}

impl RequestQueue {
    pub fn new() -> RequestQueue {
        RequestQueue {
            queue: Arc::new(Mutex::new(VecDeque::new())),
            ready_cond: Arc::new(Condvar::new()),
        }
    }

    pub fn clear(&self) {
        // Get lock and clear data. No need to update 'ready' condvar, as this can't result in more data.
        let mut queue = self.queue.lock();
        queue.clear();
    }

    // Wait for queue to have data retrievable by `next()`, with an optional timeout.
    // Uses a condvar internally to ensure a thread can wait with minimal CPU usage.
    // If multiple threads call `wait_available`, all will be notified on availability (so, competing threads may not all receive data from `next()`)
    // Returns `true` if data is available to be queried by `next()`, and false otherwise (eg: if timeout is reached)
    pub fn wait_available(&self, timeout: Option<Duration>) -> bool {
        let mut waiting = self.queue.lock();

        // Return immediately if data is currently available
        if !waiting.is_empty() {
            return true;
        }

        if let Some(timeout) = timeout {
            if self.ready_cond.wait_for(&mut waiting, timeout).timed_out() {
                return false;
            }
        } else {
            self.ready_cond.wait(&mut waiting);
        }
        !waiting.is_empty()
    }

    // Pops the next available DispatchRequest to be run by the worker.
    pub fn next(&self) -> Option<DispatchRequest> {
        let mut queue = self.queue.lock();
        queue.pop_front()
    }

    // Add a `DispatchRequest` to the `RequestQueue` (primary entry point for queuing requests).
    // If new helper functions are added, they must include a convdvar notification.
    pub fn push_request(&self, request: DispatchRequest) {
        let mut queue = self.queue.lock();
        queue.push_back(request);

        // Queue was written to, so we notify any threads with `wait_available`.
        self.ready_cond.notify_all();
    }
}

#[cfg(test)]
mod tests {
    use std::{collections::HashSet, time::Duration};
    use url::Url;

    use crate::{
        mars::ad_request::AdPlacementRequest,
        request::{DispatchRequest, RequestQueue},
        worker::DispatchRequestType,
    };

    fn example_request_ads_dispatch(identifiers: &[usize]) -> DispatchRequest {
        let mut ad_requests = HashSet::new();
        for id in identifiers {
            ad_requests.insert(AdPlacementRequest {
                content: None,
                count: 4,
                placement: format!("test_placement_{id}"),
            });
        }
        DispatchRequest::new(DispatchRequestType::RequestAds { ad_requests }, None)
    }

    #[test]
    fn identical_command_comes_out() {
        let request = example_request_ads_dispatch(&[0]);
        let command = example_request_ads_dispatch(&[0]);
        let queue = RequestQueue::new();

        queue.push_request(request.clone());
        let retrieved_dispatch = queue.next().expect("Request should exist in queue");
        assert_eq!(command, retrieved_dispatch);
    }

    #[test]
    fn waiting_if_available_returns_successfully_push_queued_request() {
        let queue = RequestQueue::new();
        let queue_clone = queue.clone();

        // Check immediate result for `wait_available`
        queue_clone.push_request(DispatchRequest::new(
            DispatchRequestType::RecordClick {
                url: Url::parse("https://example.net").unwrap(),
            },
            None,
        ));
        let available = queue.wait_available(Some(Duration::from_secs(2)));
        assert!(available);
        assert!(queue.next().is_some());

        // Check result in `wait_available` added by another thread while waiting.
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(1));
            println!("Pushing request.");
            queue_clone.push_request(DispatchRequest::new(
                DispatchRequestType::RecordClick {
                    url: Url::parse("https://example.net").unwrap(),
                },
                None,
            ));
        });

        assert_eq!(queue.next(), None);
        println!("Waiting for lock.");
        let available = queue.wait_available(Some(Duration::from_secs(2)));
        assert!(available);
        assert!(queue.next().is_some());
        assert!(queue.next().is_none());
    }

    #[test]
    fn waiting_if_available_returns_successfully_push_ad_request() {
        let queue = RequestQueue::new();
        let queue_clone = queue.clone();

        // Check immediate result for `wait_available`
        queue_clone.push_request(example_request_ads_dispatch(&[1]));
        let available = queue.wait_available(Some(Duration::from_secs(2)));
        assert!(available);
        assert!(queue.next().is_some());

        // Check result in `wait_available` added by another thread while waiting.
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(1));
            println!("Pushing request.");
            queue_clone.push_request(example_request_ads_dispatch(&[1]));
        });

        assert_eq!(queue.next(), None);
        println!("Waiting for lock.");
        let available = queue.wait_available(Some(Duration::from_secs(2)));
        assert!(available);
        assert!(queue.next().is_some());
        assert!(queue.next().is_none());
    }

    #[test]
    fn waiting_if_available_returns_unavailable() {
        let queue = RequestQueue::new();

        // Check immediate result for `wait_available`
        let available = queue.wait_available(Some(Duration::from_secs(2)));
        assert!(!available);
        assert!(queue.next().is_none());
    }
}
