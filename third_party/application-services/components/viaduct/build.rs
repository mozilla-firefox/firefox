/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

fn main() {
    if cfg!(all(feature = "ohttp", not(feature = "mozbuild-rustlib"))) {
        let nss_dir = std::env::var("NSS_DIR").expect("NSS_DIR must be set");
        println!("cargo:rerun-if-env-changed=NSS_DIR");
        let lib_dir = std::path::Path::new(&nss_dir).join("lib");
        for lib in &["pqcwrap_static", "crux", "aarch64-gcm-wrap_c_lib"] {
            // We build different libraries for different archs.  Only include the ones present in
            // `NSS_DIR`
            if lib_dir.join(format!("lib{lib}.a")).is_file() {
                println!("cargo:rustc-link-lib=static={lib}");
            }
        }
    }
}
