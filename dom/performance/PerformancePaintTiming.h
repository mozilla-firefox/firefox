/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_dom_PerformancePaintTiming_h_
#define mozilla_dom_PerformancePaintTiming_h_

#include "mozilla/dom/PaintTimingInfo.h"
#include "mozilla/dom/PerformanceEntry.h"
#include "mozilla/dom/PerformancePaintTimingBinding.h"

namespace mozilla::dom {

class Performance;

// https://w3c.github.io/paint-timing/#sec-PerformancePaintTiming
// Unlike timeToContentfulPaint, this timing is generated during
// displaylist building, when a frame is contentful, we collect
// the timestamp. Whereas, timeToContentfulPaint uses a compositor-side
// timestamp.
class PerformancePaintTiming final : public PerformanceEntry {
 public:
  PerformancePaintTiming(Performance* aPerformance, const nsAString& aName,
                         PaintTimingInfo* aPaintTimingInfo);

  NS_DECL_ISUPPORTS_INHERITED

  NS_DECL_CYCLE_COLLECTION_CLASS_INHERITED(PerformancePaintTiming,
                                           PerformanceEntry)

  JSObject* WrapObject(JSContext* aCx,
                       JS::Handle<JSObject*> aGivenProto) override;

  DOMHighResTimeStamp StartTime() const override;
  DOMHighResTimeStamp PaintTime() const {
    return mPaintTimingInfo->PaintTime(mPerformance);
  }
  Nullable<DOMHighResTimeStamp> GetPresentationTime() const {
    return mPaintTimingInfo->GetPresentationTime(mPerformance);
  }

  PaintTimingInfo* GetPaintTimingInfo() const override {
    return mPaintTimingInfo;
  }

  size_t SizeOfIncludingThis(
      mozilla::MallocSizeOf aMallocSizeOf) const override;

 private:
  ~PerformancePaintTiming();
  RefPtr<Performance> mPerformance;

  const RefPtr<PaintTimingInfo> mPaintTimingInfo;
};

}  // namespace mozilla::dom

#endif /* mozilla_dom_PerformanacePaintTiming_h___ */
