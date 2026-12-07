/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

use super::tempfile::Builder;
use super::{mock_http_server, HttpServerResponses, MockHttpServerHandle};
use bits::{BackgroundCopyManager, BitsJobState, BitsProxyUsage};
use in_process::InProcessClient;
use std::ffi::OsString;
use std::time::{Duration, Instant};

struct JobCleanup<'a> {
    manager: &'a BackgroundCopyManager,
    names: Vec<OsString>,
}

impl Drop for JobCleanup<'_> {
    fn drop(&mut self) {
        for name in &self.names {
            let _ = self.manager.cancel_jobs_by_name(name, &[]);
        }
    }
}

struct TestServer(MockHttpServerHandle);

impl Drop for TestServer {
    fn drop(&mut self) {
        self.0.shutdown();
    }
}

#[test]
fn cleanup_preserves_monitored_jobs_and_other_names() {
    let server = TestServer(mock_http_server(
        "cleanup",
        HttpServerResponses {
            body: Box::new([1, 2, 3]),
            delay: 0,
        },
    ));
    let directory = Builder::new().prefix("bits-cleanup").tempdir().unwrap();
    let name: OsString = format!("BITS cleanup {:?}", directory.path()).into();
    let mut other_name = name.clone();
    other_name.push(" other installation");
    let manager = BackgroundCopyManager::connect().unwrap();
    let _cleanup = JobCleanup {
        manager: &manager,
        names: vec![name.clone(), other_name.clone()],
    };
    let empty = manager.create_job(&name).unwrap().guid().unwrap();
    let mut suspended = manager.create_job(&name).unwrap();
    suspended
        .add_file(
            &server.0.format_url("suspended"),
            &directory.path().join("suspended.mar").into_os_string(),
        )
        .unwrap();
    let suspended = suspended.guid().unwrap();
    let other = manager.create_job(&other_name).unwrap().guid().unwrap();
    let monitored = manager.create_job(&name).unwrap().guid().unwrap();
    let mut client = InProcessClient::new(name, directory.path().into()).unwrap();
    let _monitor = client.monitor_job(monitored.clone(), 100).unwrap();

    assert!(manager.find_job_by_guid(&empty).unwrap().is_some());
    assert!(manager.find_job_by_guid(&suspended).unwrap().is_some());
    let mut previous = None;
    for index in 0..3 {
        let (started, monitor) = client
            .start_job(
                server.0.format_url("new"),
                format!("new-{}.mar", index).into(),
                BitsProxyUsage::NoProxy,
                60,
                100,
                "\r\n".into(),
            )
            .unwrap();
        assert!(manager.find_job_by_guid(&started.guid).unwrap().is_some());
        assert!(manager.find_job_by_guid(&empty).unwrap().is_none());
        assert!(manager.find_job_by_guid(&suspended).unwrap().is_none());
        if let Some(guid) = previous {
            assert!(manager.find_job_by_guid(&guid).unwrap().is_none());
        }
        assert!(manager.find_job_by_guid(&monitored).unwrap().is_some());
        assert!(manager.find_job_by_guid(&other).unwrap().is_some());
        previous = Some(started.guid);
        drop(monitor);
    }
}

#[test]
fn cleanup_removes_a_transferred_job_before_creating_another() {
    let directory = Builder::new().prefix("bits-transferred").tempdir().unwrap();
    let name: OsString = format!("BITS cleanup {:?}", directory.path()).into();
    let manager = BackgroundCopyManager::connect().unwrap();
    let _cleanup = JobCleanup {
        manager: &manager,
        names: vec![name.clone()],
    };
    let server = TestServer(mock_http_server(
        "cleanup-transferred",
        HttpServerResponses {
            body: Box::new([1, 2, 3]),
            delay: 0,
        },
    ));
    let mut client = InProcessClient::new(name, directory.path().into()).unwrap();
    let (old, mut monitor) = client
        .start_job(
            server.0.format_url("old"),
            "old.mar".into(),
            BitsProxyUsage::NoProxy,
            60,
            100,
            "\r\n".into(),
        )
        .unwrap();
    let started = Instant::now();
    loop {
        let status = monitor.get_status(10_000).unwrap().unwrap();
        match BitsJobState::from(status.state) {
            BitsJobState::Transferred => break,
            BitsJobState::Queued | BitsJobState::Connecting | BitsJobState::Transferring => {}
            state => panic!("Unexpected transfer state: {:?}", state),
        }
        assert!(started.elapsed() < Duration::from_secs(30));
    }
    drop(monitor);
    let (new, _monitor) = client
        .start_job(
            server.0.format_url("new"),
            "new.mar".into(),
            BitsProxyUsage::NoProxy,
            60,
            100,
            "\r\n".into(),
        )
        .unwrap();
    assert!(manager.find_job_by_guid(&old.guid).unwrap().is_none());
    assert!(manager.find_job_by_guid(&new.guid).unwrap().is_some());
}
