/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "PaintTimingInfo.h"

#include <cmath>

#include "Performance.h"

namespace mozilla::dom {

DOMHighResTimeStamp PaintTimingInfo::PaintTime(
    Performance* aPerformance) const {
  return aPerformance->GetReducedTimePrecisionDOMHighRes(
      mRenderingUpdateEndTime);
}

Maybe<DOMHighResTimeStamp> PaintTimingInfo::CoarsenedPresentationTime(
    Performance* aPerformance) const {
  if (mPresentationTime.IsNull()) {
    return Nothing();
  }
  DOMHighResTimeStamp time =
      aPerformance->GetDOMTiming()->TimeStampToDOMHighRes(mPresentationTime);

  // https://w3c.github.io/paint-timing/#mark-paint-timing
  // 21.3. If document's cross-origin isolated capability is false, then:
  //   1. Coarsen paintTimingInfo's implementation-defined presentation time
  //      to the next multiple of 4 milliseconds, or coarser.
  //
  // The stored time is coarsened whenever it is read instead, which exposes
  // the same values.
  if (!aPerformance->CrossOriginIsolated()) {
    constexpr double kCoarseningMs = 4.0;
    time = std::ceil(time / kCoarseningMs) * kCoarseningMs;
  }
  return Some(time);
}

Nullable<DOMHighResTimeStamp> PaintTimingInfo::GetPresentationTime(
    Performance* aPerformance) const {
  Maybe<DOMHighResTimeStamp> time = CoarsenedPresentationTime(aPerformance);
  if (!time) {
    return nullptr;
  }
  return aPerformance->ReduceTimePrecision(*time);
}

DOMHighResTimeStamp PaintTimingInfo::DefaultPaintTimestamp(
    Performance* aPerformance) const {
  Nullable<DOMHighResTimeStamp> presentationTime =
      GetPresentationTime(aPerformance);
  return presentationTime.IsNull() ? PaintTime(aPerformance)
                                   : presentationTime.Value();
}

}  // namespace mozilla::dom
