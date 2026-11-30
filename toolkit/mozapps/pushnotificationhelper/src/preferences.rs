/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

use std::fs::File;
use std::io;
use std::path::Path;

const USER_PREF_PREAMBLE: &str = "user_pref(\"";
const USER_PREFS_UAID_NAME: &str = "dom.push.userAgentID";
const USER_PREFS_SERVER_NAME: &str = "dom.push.serverURL";
const PREFS_FILE_NAME: &str = "prefs.js";
const DEFAULT_PUSH_SERVICE: &str = "wss://push.services.mozilla.com/";

fn load_details_from_buffer(input: impl io::BufRead) -> Option<(String, String)> {
    let line_reader = input.lines();

    let mut uaid: Option<String> = None;
    let mut server_url: Option<String> = None;

    for line in line_reader.map_while(Result::ok) {
        if !line.starts_with(USER_PREF_PREAMBLE) {
            continue;
        }

        // Skip the user_pref(" preamble
        let name_slice = &line[11..];
        if name_slice.starts_with(USER_PREFS_UAID_NAME) {
            match name_slice.splitn(4, '\"').skip(2).next() {
                Some(value) => {
                    if value.is_empty() {
                        eprintln!("Empty userAgentID found in {line}");
                        return None;
                    } else {
                        uaid = Some(String::from(value));
                    }
                },
                None => {
                    eprintln!("No userAgentID found in {line}");
                    return None;
                }
            }
        } else if name_slice.starts_with(USER_PREFS_SERVER_NAME) {
            let Some(value) = name_slice.splitn(4, '\"').skip(2).next() else {
                eprintln!("No serverURL found in {line}");
                return None;
            };

            server_url = Some(String::from(value));
        }
    }

    if server_url == None {
        server_url = Some(DEFAULT_PUSH_SERVICE.to_owned());
    }

    if let Some(uaid) = uaid && let Some(server_url) = server_url {
        return Some((uaid, server_url));
    }

    return None;
}

/// Loads the preferences file, trying to find the Uaid and push server values
pub fn load_prefs(profile_path: &Path) -> Result<Option<(String, String)>, io::Error> {
    let file_path = profile_path.to_owned().join(PREFS_FILE_NAME);
    let file = File::open(file_path)?;

    return Ok(load_details_from_buffer(io::BufReader::new(file)));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn load_prefs_finds_prefs() {
        let test_prefs = r#"
user_pref("dom.push.userAgentID", "test");
user_pref("dom.push.serverURL", "wss://test.example.com");
        "#;

        let mut test_stream = test_prefs.as_bytes();
        let (uaid, server_url) = load_details_from_buffer(&mut test_stream).unwrap();
        assert_eq!(uaid, "test");
        assert_eq!(server_url, "wss://test.example.com");
    }

        #[test]
    fn load_prefs_missing_server() {
        let test_prefs = r#"
user_pref("dom.push.userAgentID", "test");
        "#;

        let mut test_stream = test_prefs.as_bytes();
        let (uaid, server_url) = load_details_from_buffer(&mut test_stream).unwrap();
        assert_eq!(uaid, "test");
        assert_eq!(server_url, DEFAULT_PUSH_SERVICE);
    }

    #[test]
    fn load_prefs_missing_uaid() {
        let test_prefs = r#"
user_pref("test.pref.test", 8);
user_pref("dom.push.serverURL", "wss://test.example.com");
        "#;

        let mut test_stream = test_prefs.as_bytes();
        assert_eq!(None, load_details_from_buffer(&mut test_stream));
    }

    #[test]
    fn load_prefs_empty_uaid() {
        let test_prefs = r#"
user_pref("dom.push.userAgentID", "");
user_pref("dom.push.serverURL", "wss://test.example.com");
        "#;

        let mut test_stream = test_prefs.as_bytes();
        assert_eq!(None, load_details_from_buffer(&mut test_stream));
    }
}
