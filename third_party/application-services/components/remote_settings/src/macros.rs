/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#[macro_export]
macro_rules! packaged_collections {
    ($(($bucket:expr, $collection:expr)),* $(,)?) => {
        fn get_packaged_data(collection_name: &str) -> Option<&'static str> {
            match collection_name {
                $($collection => Some(include_str!(concat!(
                    env!("CARGO_MANIFEST_DIR"),
                    "/dumps/",
                    $bucket,
                    "/",
                    $collection,
                    ".json"
                ))),)*
                _ => None,
            }
        }

        /// Get just the timestamp, which is stored separately. This allows
        /// checking which data is newer without paying the cost of parsing
        /// the full packaged JSON.
        fn get_packaged_timestamp(collection_name: &str) -> Option<u64> {
            match collection_name {
                $($collection => {
                    let timestamp_str = include_str!(concat!(
                        env!("CARGO_MANIFEST_DIR"),
                        "/dumps/",
                        $bucket,
                        "/",
                        $collection,
                        ".timestamp"
                    ));
                    timestamp_str.trim().parse().ok()
                }),*
                _ => None,
            }
        }
    };
}

/// Each entry is `(bucket, collection) => [filenames]`, optionally with the
/// `all` keyword before the list: `(bucket, collection) => all [filenames]`.
///
/// The keyword is only used by `cargo remote-settings dump-sync`:
/// - `all`: every attachment in the collection is packaged. dump-sync adds
///   and removes filenames from the list as records change.
/// - no keyword: only the listed attachments are packaged. dump-sync keeps
///   them up to date, and fails if one of them is removed from the server.
#[macro_export]
macro_rules! packaged_attachments {
    () => {
        fn get_packaged_attachment(collection_name: &str, filename: &str) -> Option<(&'static [u8], &'static str)> {
            None
        }

        #[cfg(test)]
        const PACKAGED_ATTACHMENT_LISTS: &'static [(&'static str, &'static str, &'static [&'static str])] = &[];
    };
    ($(($bucket:expr, $collection:expr) => $($mode:ident)? [$($filename:expr),* $(,)?]),* $(,)?) => {
        /// (collection, mode keyword or "", filenames) for each entry, so
        /// tests can check the packaged attachments against the dumps.
        #[cfg(test)]
        const PACKAGED_ATTACHMENT_LISTS: &'static [(&'static str, &'static str, &'static [&'static str])] = &[
            $(($collection, stringify!($($mode)?), &[$($filename),*]),)*
        ];

        fn get_packaged_attachment(collection_name: &str, filename: &str) -> Option<(&'static [u8], &'static str)> {
            match (collection_name, filename) {
                $($(
                    ($collection, $filename) => Some((
                        include_bytes!(concat!(
                            env!("CARGO_MANIFEST_DIR"),
                            "/dumps/",
                            $bucket,
                            "/attachments/",
                            $collection,
                            "/",
                            $filename
                        )),
                        include_str!(concat!(
                            env!("CARGO_MANIFEST_DIR"),
                            "/dumps/",
                            $bucket,
                            "/attachments/",
                            $collection,
                            "/",
                            $filename,
                            ".meta.json"
                        ))
                    )),
                )*)*
                _ => None,
            }
        }
    };
}
