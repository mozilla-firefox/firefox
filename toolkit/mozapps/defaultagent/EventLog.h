/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef DEFAULT_BROWSER_AGENT_EVENT_LOG_H_
#define DEFAULT_BROWSER_AGENT_EVENT_LOG_H_

#ifdef NS_NO_XPCOM

#  include "mozilla/Types.h"

MOZ_BEGIN_EXTERN_C

extern MOZ_EXPORT const wchar_t* gWinEventLogSourceName;

MOZ_END_EXTERN_C

#  include "mozilla/WindowsEventLog.h"

#  define LOG_ERROR(hr) MOZ_WIN_EVENT_LOG_ERROR(gWinEventLogSourceName, hr)
#  define LOG_ERROR_MESSAGE(format, ...) \
    MOZ_WIN_EVENT_LOG_ERROR_MESSAGE(gWinEventLogSourceName, format, __VA_ARGS__)

#else

#  include <windows.h>

#  include "mozilla/Attributes.h"
#  include "mozilla/Logging.h"

namespace mozilla::default_agent {

extern LazyLogModule gDefaultAgentLog;

void LogErrorHresult(HRESULT aHr, const char* aFunction, int aLine);

MOZ_FORMAT_WPRINTF(1, 4)
void LogErrorMessage(const wchar_t* aFormat, const char* aFunction, int aLine,
                     ...);

}  // namespace mozilla::default_agent

#  define LOG_ERROR(hr)                                                      \
    do {                                                                     \
      if (MOZ_LOG_TEST(mozilla::default_agent::gDefaultAgentLog,             \
                       mozilla::LogLevel::Error)) {                          \
        mozilla::default_agent::LogErrorHresult(hr, __FUNCTION__, __LINE__); \
      }                                                                      \
    } while (0)

#  define LOG_ERROR_MESSAGE(format, ...)                                  \
    do {                                                                  \
      if (MOZ_LOG_TEST(mozilla::default_agent::gDefaultAgentLog,          \
                       mozilla::LogLevel::Error)) {                       \
        mozilla::default_agent::LogErrorMessage(format, __FUNCTION__,     \
                                                __LINE__, ##__VA_ARGS__); \
      }                                                                   \
    } while (0)

#endif  // NS_NO_XPCOM

#endif  // DEFAULT_BROWSER_AGENT_EVENT_LOG_H_
