/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

use std::fs;

const CRASH_ANNOTATIONS_YAML: &str = "../CrashAnnotations.yaml";

fn main() {
    let yaml = fs::read(CRASH_ANNOTATIONS_YAML).expect("Could not read CrashAnnotations.yaml");
    println!(
        "cargo:rustc-env=CRASH_ANNOTATIONS_HASH={}",
        crc32fast::hash(&yaml)
    );
    println!("cargo:rerun-if-changed={CRASH_ANNOTATIONS_YAML}");
}
