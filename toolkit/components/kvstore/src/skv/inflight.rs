/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

//! Process-wide tracking of in-flight kvstore work, so that the shutdown
//! blocker can stop accepting requests and wait for accepted ones to finish
//! before it closes the stores.

use futures::{future::poll_fn, task::AtomicWaker};
use std::{sync::Mutex, task::Poll};

use super::interface::InterfaceError;

/// The step the shutdown close has reached, reported by the shutdown blocker
/// so that a crash report for a hang says where it got stuck.
#[derive(Clone, Copy)]
pub enum Phase {
    WaitingForRequests,
    ClosingStores,
    Done,
}

impl Phase {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::WaitingForRequests => "waiting for requests",
            Self::ClosingStores => "closing stores",
            Self::Done => "done",
        }
    }
}

struct State {
    pending: usize,
    closing: bool,
    phase: Phase,
}

static STATE: Mutex<State> = Mutex::new(State {
    pending: 0,
    closing: false,
    phase: Phase::WaitingForRequests,
});
static CHANGED: AtomicWaker = AtomicWaker::new();

/// One unit of in-flight work, counted until the guard is dropped.
#[must_use]
pub struct Guard;

/// Starts close or cleanup work, which must still run after shutdown has
/// started, so it is counted but never rejected.
pub fn begin() -> Guard {
    STATE.lock().unwrap().pending += 1;
    Guard
}

/// Starts a request, or fails with `NS_ERROR_ABORT` once `stop_accepting`
/// has been called.
pub fn begin_request() -> Result<Guard, InterfaceError> {
    let mut state = STATE.lock().unwrap();
    if state.closing {
        return Err(InterfaceError::Nsresult(nserror::NS_ERROR_ABORT));
    }
    state.pending += 1;
    Ok(Guard)
}

/// Makes `begin_request` fail from now on. Returns `true` only on the first
/// call, so that a single caller goes on to close the stores.
pub fn stop_accepting() -> bool {
    let mut state = STATE.lock().unwrap();
    !std::mem::replace(&mut state.closing, true)
}

/// Returns the number of guards that have not been dropped yet.
pub fn pending() -> usize {
    STATE.lock().unwrap().pending
}

pub fn phase() -> Phase {
    STATE.lock().unwrap().phase
}

pub fn set_phase(phase: Phase) {
    STATE.lock().unwrap().phase = phase;
}

impl Drop for Guard {
    fn drop(&mut self) {
        STATE.lock().unwrap().pending -= 1;
        CHANGED.wake();
    }
}

struct Registration;

impl Drop for Registration {
    fn drop(&mut self) {
        // The waker retains the shutdown task's thread, including after Ready.
        drop(CHANGED.take());
    }
}

/// Resolves once no work is in flight. Only one task may wait at a time.
pub async fn wait_for_idle() {
    let _registration = Registration;
    poll_fn(|cx| {
        CHANGED.register(cx.waker());
        if pending() == 0 {
            Poll::Ready(())
        } else {
            Poll::Pending
        }
    })
    .await;
}
