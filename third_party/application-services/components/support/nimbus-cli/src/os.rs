// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.pub

// We intentionally do not use compile time `#[cfg]` to determine feature
// availability (e.g., iOS support is only available on macOS) so that we do not
// have to litter `#[cfg(target_os = "...")]` or `#[allow(dead_code)]` throughout
// the codebase.
//
// It also means that all the code will be type checked on all platforms, so
// someone working on linux doesn't have to worry about breaking the
// macOS-specific bits and vice-versa.
//
// The platform-specific code only shells out to `xcrun`, which doesn't exist on
// non-macOS platforms.

pub fn is_macos_aarch64() -> bool {
    is_macos() && std::env::consts::ARCH == "aarch64"
}

pub fn is_macos() -> bool {
    std::env::consts::OS == "macos"
}
