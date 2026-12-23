/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

use crate::error::*;
use rusqlite::Row;
use std::time;
use url::Url;

pub fn url_host_port(url_str: &str) -> Option<String> {
    let url = Url::parse(url_str).ok()?;
    let host = url.host_str()?;
    Some(if let Some(p) = url.port() {
        format!("{}:{}", host, p)
    } else {
        host.to_string()
    })
}

/// Reads a millisecond timestamp column as a duration since the Unix epoch.
///
/// Unlike `SystemTime`, `Duration` supports the full sanitized timestamp range
/// on all platforms, avoiding overflow panics (bug 2106022).
pub fn duration_since_epoch_from_row(row: &Row<'_>, col_name: &str) -> Result<time::Duration> {
    let time_ms = row.get::<_, Option<i64>>(col_name)?.unwrap_or_default();
    Ok(duration_since_epoch_from_millis(time_ms))
}

/// Turns a millisecond timestamp from an untrusted source into the time elapsed since the
/// Unix epoch. Out-of-range values become zero, see `sanitize_timestamp`.
pub fn duration_since_epoch_from_millis(time_ms: i64) -> time::Duration {
    // `sanitize_timestamp` guarantees a non-negative value, so this cast is lossless.
    time::Duration::from_millis(sanitize_timestamp(time_ms) as u64)
}

// The bound and the repair itself live next to `Timestamp` in the `types` crate, so
// logins and autofill cannot drift on what a representable date is.
pub use types::sanitize_timestamp;

pub fn duration_ms_i64(d: time::Duration) -> i64 {
    (d.as_secs() as i64) * 1000 + (i64::from(d.subsec_nanos()) / 1_000_000)
}

pub fn system_time_ms_i64(t: time::SystemTime) -> i64 {
    duration_ms_i64(t.duration_since(time::UNIX_EPOCH).unwrap_or_default())
}

#[cfg(test)]
pub(crate) fn init_test_logging() {
    use std::sync::Once;
    static INIT_LOGGING: Once = Once::new();
    INIT_LOGGING.call_once(|| {
        error_support::init_for_tests_with_level(error_support::Level::Trace);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read_local_modified(value: Option<i64>) -> time::Duration {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        conn.execute("CREATE TABLE t (local_modified INTEGER)", [])
            .unwrap();
        conn.execute("INSERT INTO t VALUES (?)", [value]).unwrap();
        conn.query_row("SELECT local_modified FROM t", [], |row| {
            Ok(duration_since_epoch_from_row(row, "local_modified"))
        })
        .unwrap()
        .unwrap()
    }

    #[test]
    fn test_duration_since_epoch_from_row_survives_negative() {
        // Reading a negative timestamp used to reinterpret it as a u64, producing a duration
        // of some 580 million years.
        assert_eq!(read_local_modified(Some(-1)), time::Duration::ZERO);
        assert_eq!(read_local_modified(Some(i64::MIN)), time::Duration::ZERO);
        assert_eq!(read_local_modified(None), time::Duration::ZERO);
    }

    #[test]
    fn test_duration_since_epoch_from_row_beyond_windows_system_time() {
        // Bug 2106022: these are valid JS dates, but past the end of a Windows SystemTime
        // (around the year 30828), so adding them to UNIX_EPOCH panicked there.
        // A microsecond timestamp read as milliseconds lands in this range.
        for ms in [1_765_000_000_000_000, types::MAX_DATE_MS] {
            assert_eq!(
                read_local_modified(Some(ms)),
                time::Duration::from_millis(ms as u64)
            );
        }
        assert_eq!(
            read_local_modified(Some(types::MAX_DATE_MS + 1)),
            time::Duration::ZERO
        );
        assert_eq!(read_local_modified(Some(i64::MAX)), time::Duration::ZERO);
    }

    #[test]
    fn test_duration_since_epoch_from_millis() {
        // The dupe path in the sync engine reads time_password_changed without going
        // through the database, so it relies on this sanitizing too.
        assert_eq!(duration_since_epoch_from_millis(-1), time::Duration::ZERO);
        assert_eq!(
            duration_since_epoch_from_millis(types::MAX_DATE_MS),
            time::Duration::from_millis(types::MAX_DATE_MS as u64)
        );
        assert_eq!(
            duration_since_epoch_from_millis(types::MAX_DATE_MS + 1),
            time::Duration::ZERO
        );
    }
}
