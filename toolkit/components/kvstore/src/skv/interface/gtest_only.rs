/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

pub use super::inflight::{begin, wait_for_idle};
use super::*;

/// Checks that dropping a handle without closing it invalidates its client
/// and closes the store once no other client uses it.
pub async fn database_handle_drop() {
    let root = Coordinator::get_or_create().client_with_name("skv:test:root");
    let handle = KeyValueDatabase::new(
        root.child_with_name("skv:test:handle").unwrap(),
        StorePath::for_in_memory(),
        "db".into(),
    )
    .unwrap();
    let signal = handle.client.signal();
    let store = handle.store().unwrap();
    let opened = store.clone();
    handle
        .request("skv:test:open", move || {
            Database::new(&opened, "db")
                .put(&[(Key::from("key"), Some(Value::from(serde_json::json!(42))))])?;
            Ok(())
        })
        .await
        .unwrap();
    drop(handle);
    wait_for_idle().await;
    assert!(signal.is_aborted());
    assert!(matches!(store.writer(), Err(StoreError::Closed)));
    root.invalidate();
}

/// Checks that the shutdown close waits for requests already running on
/// different handles, and closes the store after them.
pub async fn shutdown_with_pending_read() {
    use std::{sync::mpsc, time::Duration};

    let root = Coordinator::get_or_create().client_with_name("skv:test:read-root");
    let path = StorePath::for_in_memory();
    let first = KeyValueDatabase::new(
        root.child_with_name("skv:test:first").unwrap(),
        path.clone(),
        "db".into(),
    )
    .unwrap();
    let second = KeyValueDatabase::new(
        root.child_with_name("skv:test:second").unwrap(),
        path,
        "db".into(),
    )
    .unwrap();
    let store = first.store().unwrap();
    let (ready_tx, ready_rx) = mpsc::channel();
    let (release_tx, release_rx) = mpsc::channel();
    let read = first.request("skv:test:pending-read", move || {
        ready_tx.send(()).unwrap();
        release_rx.recv_timeout(Duration::from_secs(10)).unwrap();
        Ok(())
    });
    ready_rx.recv_timeout(Duration::from_secs(5)).unwrap();
    let writer = second.store().unwrap();
    let (write_tx, write_rx) = mpsc::channel();
    let write = second.request("skv:test:independent-write", move || {
        write_rx.recv_timeout(Duration::from_secs(10)).unwrap();
        Database::new(&writer, "db")
            .put(&[(Key::from("key"), Some(Value::from(serde_json::json!(42))))])?;
        Ok(())
    });
    let mut closing = Box::pin(KeyValueServiceShutdownBlocker::close(root));
    // Both the read and write are in-flight; close waits for them.
    assert!(futures::poll!(closing.as_mut()).is_pending());
    write_tx.send(()).unwrap();
    release_tx.send(()).unwrap();
    closing.await;
    write.await.unwrap();
    read.await.unwrap();
    assert!(matches!(store.writer(), Err(StoreError::Closed)));
}

/// Checks that a request whose dispatch is rejected releases its in-flight
/// guard, so shutdown doesn't wait for it forever.
pub async fn rejected_dispatch() {
    let thread = moz_task::create_thread("skv:test:closed-target").unwrap();
    unsafe { thread.Shutdown() }.to_result().unwrap();
    let pending = inflight::begin_request().unwrap();
    let request = dispatch(
        "skv:test:rejected",
        Some(thread.coerce()),
        move || -> Result<(), InterfaceError> {
            let _pending = pending;
            unreachable!("a closed target must reject dispatch");
        },
    );
    assert!(request.await.is_err());
    assert_eq!(inflight::pending(), 0);
}
