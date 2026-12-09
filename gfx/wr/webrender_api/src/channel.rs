/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

use std::sync::mpsc;

pub use std::sync::mpsc::{Receiver, Sender, SyncSender};

/// A create a channel intended for one-shot uses, for example the channels
/// created to block on a synchronous query and then discarded,
pub fn single_msg_channel<T>() -> (SyncSender<T>, Receiver<T>) {
    mpsc::sync_channel(1)
}

/// Creates a channel that does not limit the number of messages held at a
/// given time and therefore doesn't block when sending.
pub fn unbounded_channel<T>() -> (Sender<T>, Receiver<T>) {
    mpsc::channel()
}
