/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef GFXTEXTURESREPORTER_H_
#define GFXTEXTURESREPORTER_H_

#include "GLTypes.h"
#include "mozilla/Atomics.h"
#include "nsIMemoryReporter.h"

namespace mozilla {
namespace gl {

class GfxTexturesReporter final : public nsIMemoryReporter {
  ~GfxTexturesReporter() = default;

 public:
  NS_DECL_ISUPPORTS

  GfxTexturesReporter() {
#ifdef DEBUG
    // There must be only one instance of this class, due to |sAmount|
    // being static.  Assert this.
    static bool hasRun = false;
    MOZ_ASSERT(!hasRun);
    hasRun = true;
#endif
  }

  enum MemoryUse {
    // when memory being allocated is reported to a memory reporter
    MemoryAllocated,
    // when memory being freed is reported to a memory reporter
    MemoryFreed
  };

  // When memory is used/freed for tile textures, call this method to update
  // the value reported by this memory reporter.
  static void UpdateAmount(MemoryUse action, size_t amount);

  NS_IMETHOD CollectReports(nsIHandleReportCallback* aHandleReport,
                            nsISupports* aData, bool aAnonymize) override {
    MOZ_COLLECT_REPORT("gfx-textures", KIND_OTHER, UNITS_BYTES,
                       int64_t(sAmount),
                       "Memory used for storing GL textures.");

    MOZ_COLLECT_REPORT("gfx-textures-peak", KIND_OTHER, UNITS_BYTES,
                       int64_t(sPeakAmount),
                       "Peak memory used for storing GL textures.");

    return NS_OK;
  }

 private:
  static Atomic<size_t> sAmount;
  static Atomic<size_t> sPeakAmount;
};

}  // namespace gl
}  // namespace mozilla

#endif  // GFXTEXTURESREPORTER_H_
