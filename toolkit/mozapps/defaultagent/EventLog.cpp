/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "EventLog.h"

#ifdef NS_NO_XPCOM

const wchar_t* gWinEventLogSourceName =
    L"" MOZ_APP_DISPLAYNAME " Default Browser Agent";

#else

#  include <cstdarg>
#  include <memory>

#  include "nsString.h"

namespace mozilla::default_agent {

LazyLogModule gDefaultAgentLog{"DefaultAgent"};

void LogErrorHresult(HRESULT aHr, const char* aFunction, int aLine) {
  // 0x%lX prints the HRESULT, which is a long, in hex with a 0x prefix
  MOZ_LOG(gDefaultAgentLog, LogLevel::Error,
          ("0x%lX in %s:%d", aHr, aFunction, aLine));
}

void LogErrorMessage(const wchar_t* aFormat, const char* aFunction, int aLine,
                     ...) {
  // Measure how many wide characters the formatted message needs
  va_list ap;
  va_start(ap, aLine);
  int bufferSize{_vscwprintf(aFormat, ap)};
  va_end(ap);
  if (bufferSize < 0) {
    return;
  }
  ++bufferSize;  // Extra character for the terminating null

  // Allocate a buffer for the formatted message
  auto message{std::make_unique<wchar_t[]>(bufferSize)};

  // Write the format and its arguments into the buffer
  va_start(ap, aLine);
  vswprintf(message.get(), bufferSize, aFormat, ap);
  va_end(ap);

  // MOZ_LOG takes narrow strings, so convert the message to UTF-8
  NS_ConvertUTF16toUTF8 utf8Message{message.get()};

  MOZ_LOG(gDefaultAgentLog, LogLevel::Error,
          ("%s (%s:%d)", utf8Message.get(), aFunction, aLine));
}

}  // namespace mozilla::default_agent

#endif  // NS_NO_XPCOM
