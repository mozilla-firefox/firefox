/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "minidump/MinidumpHandler.h"

#include <stdlib.h>

#include "jsapi.h"

#include "linux/handler/exception_handler.h"

using google_breakpad::ExceptionHandler;
using google_breakpad::MinidumpDescriptor;

static ExceptionHandler* gExceptionHandler = nullptr;

static bool Filter(void* /* context */) {
  return !js::WasIntentionalCrashNoted();
}

void js::minidump::InstallFromEnvironment() {
  const char* dir = getenv("JS_MINIDUMP_DIR");
  if (!dir || !*dir || gExceptionHandler) {
    return;
  }

  MinidumpDescriptor descriptor(dir);
  gExceptionHandler = new ExceptionHandler(descriptor, Filter, nullptr, nullptr,
                                           /* install_handler = */ true,
                                           /* server_fd = */ -1);
}
