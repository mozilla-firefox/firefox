/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// This entire library intentionally does nothing, as the old breakpad injector
// code was not compatible with the crash generator client being compiled with
// MOZ_OXIDIZED_BREAKPAD.
//
// See Bug 2104202 for more details.

bool __attribute__((visibility("default"))) gBreakpadInjectorEnabled = false;

bool TestEnabled(void* /* context */) { return gBreakpadInjectorEnabled; }

bool SetGlobalExceptionHandler(...) { return false; }

void __attribute__((constructor)) SetBreakpadExceptionHandler() {}
