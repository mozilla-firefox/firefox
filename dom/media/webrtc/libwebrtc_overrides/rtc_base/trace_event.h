/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// This header is diverted to a similar header in Gecko, that is defining the
// same macros, modified to talk to the Gecko Profiler.
#ifndef DOM_MEDIA_WEBRTC_LIBWEBRTC_OVERRIDES_RTC_BASE_TRACE_EVENT_H_
#define DOM_MEDIA_WEBRTC_LIBWEBRTC_OVERRIDES_RTC_BASE_TRACE_EVENT_H_

#include <cstdint>
#include <type_traits>

#include "GeckoTraceEvent.h"

namespace webrtc {

// Stand-ins for the perfetto types that libwebrtc passes to the perfetto-style
// TRACE_EVENT macros. They are in webrtc:: so that libwebrtc code finds them
// before the ::perfetto namespace of Gecko's perfetto SDK.
namespace perfetto {
struct Track {
  static Track FromPointer(const void* aPtr) {
    return {reinterpret_cast<uintptr_t>(aPtr)};
  }
  uint64_t id;
};
struct Flow {
  static Flow ProcessScoped(uint64_t aId) { return {aId}; }
  uint64_t id;
};
struct TerminatingFlow {
  static TerminatingFlow ProcessScoped(uint64_t aId) { return {aId}; }
  uint64_t id;
};
struct EventContext {};
}  // namespace perfetto
}  // namespace webrtc

#if RTC_TRACE_EVENTS_ENABLED
namespace webrtc::trace_event_internal {

// Converts the arguments of a perfetto-style trace event into the argument
// arrays of TRACE_EVENT_API_ADD_TRACE_EVENT. Construct and Emit() in one full
// expression so that temporaries referenced by string arguments stay alive.
class PerfettoStyleArgs {
 public:
  template <typename... Args>
  explicit PerfettoStyleArgs(const Args&... aArgs) {
    Collect(aArgs...);
  }

  void Emit(char aPhase, const unsigned char* aCategoryEnabled,
            const char* aName) {
    TRACE_EVENT_API_ADD_TRACE_EVENT(aPhase, aCategoryEnabled, aName, kNoEventId,
                                    mNum, mNames, mTypes, mValues,
                                    TRACE_EVENT_FLAG_NONE);
  }

 private:
  static constexpr int kMaxArgs = 2;

  void Collect() {}
  template <typename... Rest>
  void Collect(const perfetto::Track&, const Rest&... aRest) {
    Collect(aRest...);
  }
  // Flow ids are reported as "timestamp" rather than "flow" to keep the marker
  // argument the decoder markers had before the perfetto patches were removed:
  // libwebrtc's only flows (in generic_decoder.cc) use the RTP timestamp as id.
  // Switch to "flow" if a flow id that isn't a timestamp shows up.
  template <typename... Rest>
  void Collect(const perfetto::Flow& aFlow, const Rest&... aRest) {
    Add("timestamp", static_cast<unsigned long long>(aFlow.id));
    Collect(aRest...);
  }
  template <typename... Rest>
  void Collect(const perfetto::TerminatingFlow& aFlow, const Rest&... aRest) {
    Add("timestamp", static_cast<unsigned long long>(aFlow.id));
    Collect(aRest...);
  }
  template <typename V, typename... Rest>
  void Collect(const char* aKey, const V& aValue, const Rest&... aRest) {
    Add(aKey, aValue);
    Collect(aRest...);
  }
  template <typename F, typename = std::enable_if_t<std::is_invocable_v<
                            const F&, perfetto::EventContext>>>
  void Collect(const F&) {}

  template <typename V>
  void Add(const char* aKey, const V& aValue) {
    if (mNum < kMaxArgs) {
      mNames[mNum] = aKey;
      SetTraceValue(aValue, &mTypes[mNum], &mValues[mNum]);
      ++mNum;
    }
  }

  int mNum = 0;
  const char* mNames[kMaxArgs] = {};
  unsigned char mTypes[kMaxArgs] = {};
  unsigned long long mValues[kMaxArgs] = {};
};

}  // namespace webrtc::trace_event_internal

#  define TRACE_EVENT(category, name, ...)                                    \
    INTERNAL_TRACE_EVENT_GET_CATEGORY_INFO(category);                         \
    webrtc::trace_event_internal::TraceEndOnScopeClose                        \
        INTERNAL_TRACE_EVENT_UID(profileScope);                               \
    if (*INTERNAL_TRACE_EVENT_UID(catstatic)) {                               \
      webrtc::trace_event_internal::PerfettoStyleArgs(__VA_ARGS__)            \
          .Emit(TRACE_EVENT_PHASE_BEGIN, INTERNAL_TRACE_EVENT_UID(catstatic), \
                name);                                                        \
      INTERNAL_TRACE_EVENT_UID(profileScope)                                  \
          .Initialize(INTERNAL_TRACE_EVENT_UID(catstatic), name);             \
    }
#  define TRACE_EVENT_INSTANT(category, name, ...)                   \
    do {                                                             \
      INTERNAL_TRACE_EVENT_GET_CATEGORY_INFO(category);              \
      if (*INTERNAL_TRACE_EVENT_UID(catstatic)) {                    \
        webrtc::trace_event_internal::PerfettoStyleArgs(__VA_ARGS__) \
            .Emit(TRACE_EVENT_PHASE_INSTANT,                         \
                  INTERNAL_TRACE_EVENT_UID(catstatic), name);        \
      }                                                              \
    } while (0)
#else
#  define TRACE_EVENT(category, name, ...) RTC_NOOP()
#  define TRACE_EVENT_INSTANT(category, name, ...) RTC_NOOP()
#endif

// Track-scoped slices can begin and end on different threads and their END
// carries no name, so they can't become Gecko profiler interval markers.
#define TRACE_EVENT_BEGIN(category, name, ...) RTC_NOOP()
#define TRACE_EVENT_END(category, ...) RTC_NOOP()
#define TRACE_EVENT_CATEGORY_ENABLED(category) false
#define TRACE_COUNTER(category, track, ...) RTC_NOOP()

#endif  // DOM_MEDIA_WEBRTC_LIBWEBRTC_OVERRIDES_RTC_BASE_TRACE_EVENT_H_
