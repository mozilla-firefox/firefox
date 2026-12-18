/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "PerformancePaintTiming.h"

#include "MainThreadUtils.h"
#include "Performance.h"
#include "mozilla/dom/PerformanceMeasureBinding.h"
#include "nsGkAtoms.h"

using namespace mozilla::dom;

NS_IMPL_CYCLE_COLLECTION_INHERITED(PerformancePaintTiming, PerformanceEntry,
                                   mPerformance)

NS_INTERFACE_MAP_BEGIN_CYCLE_COLLECTION(PerformancePaintTiming)
NS_INTERFACE_MAP_END_INHERITING(PerformanceEntry)

NS_IMPL_ADDREF_INHERITED(PerformancePaintTiming, PerformanceEntry)
NS_IMPL_RELEASE_INHERITED(PerformancePaintTiming, PerformanceEntry)

PerformancePaintTiming::PerformancePaintTiming(
    Performance* aPerformance, const nsAString& aName,
    PaintTimingInfo* aPaintTimingInfo)
    : PerformanceEntry(aPerformance->GetParentObject(), aName,
                       nsGkAtoms::paint),
      mPerformance(aPerformance),
      mPaintTimingInfo(aPaintTimingInfo) {
  MOZ_ASSERT(mPaintTimingInfo);
}

PerformancePaintTiming::~PerformancePaintTiming() = default;

JSObject* PerformancePaintTiming::WrapObject(
    JSContext* aCx, JS::Handle<JSObject*> aGivenProto) {
  return PerformancePaintTiming_Binding::Wrap(aCx, this, aGivenProto);
}

// https://w3c.github.io/paint-timing/#sec-PerformancePaintTiming
// The startTime attribute's getter must return the default paint timestamp for
// this's paint timing info.
DOMHighResTimeStamp PerformancePaintTiming::StartTime() const {
  return mPaintTimingInfo->DefaultPaintTimestamp(mPerformance);
}

size_t PerformancePaintTiming::SizeOfIncludingThis(
    mozilla::MallocSizeOf aMallocSizeOf) const {
  return aMallocSizeOf(this) + SizeOfExcludingThis(aMallocSizeOf);
}
