/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Arc,
};

/// Checks that `wait_for_idle` drops its registered waker when it completes
/// and when it is cancelled, and wakes the task only when work finishes.
pub fn idle_wait_releases_waker() {
    use kvstore::skv::interface::gtest_only::{begin, wait_for_idle};
    use std::{
        future::Future,
        task::{Context, Wake, Waker},
    };

    struct WakeCounter(AtomicUsize);

    impl Wake for WakeCounter {
        fn wake(self: Arc<Self>) {
            self.0.fetch_add(1, Ordering::SeqCst);
        }
    }

    for (pending, cancel) in [(false, false), (true, false), (true, true)] {
        let counter = Arc::new(WakeCounter(AtomicUsize::new(0)));
        let waker = Waker::from(counter.clone());
        let mut cx = Context::from_waker(&waker);
        let request = pending.then(begin);
        let mut wait = Box::pin(wait_for_idle());
        assert_eq!(wait.as_mut().poll(&mut cx).is_pending(), pending);
        if cancel {
            drop(wait);
            assert_eq!(Arc::strong_count(&counter), 2);
            drop(request);
            assert_eq!(counter.0.load(Ordering::SeqCst), 0);
        } else {
            if pending {
                drop(request);
                assert_eq!(counter.0.load(Ordering::SeqCst), 1);
                assert!(wait.as_mut().poll(&mut cx).is_ready());
            }
            drop(wait);
            assert_eq!(Arc::strong_count(&counter), 2);
        }
    }
}
