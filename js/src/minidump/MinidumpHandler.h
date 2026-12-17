/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef minidump_MinidumpHandler_h
#define minidump_MinidumpHandler_h

namespace js::minidump {

// If $JS_MINIDUMP_DIR is set, install a Breakpad exception handler that writes
// a minidump into that directory when the process crashes, unless
// js::NoteIntentionalCrash() was called first. Must be called before JS_Init
// so that the engine's signal handlers chain to it.
void InstallFromEnvironment();

}  // namespace js::minidump

#endif  // minidump_MinidumpHandler_h
