/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef TOOLKIT_CRASHREPORTER_DIRECTAUXVDUMPINFO_H_
#define TOOLKIT_CRASHREPORTER_DIRECTAUXVDUMPINFO_H_

#include <stddef.h>

// Must match layout of structure defined in
// third_party/rust/minidump-writer/src/linux/auxv/mod.rs
struct DirectAuxvDumpInfo {
  size_t program_header_count;
  size_t program_header_address;
  size_t linux_gate_address;
  size_t entry_address;
};

#endif  // TOOLKIT_CRASHREPORTER_DIRECTAUXVDUMPINFO_H_
