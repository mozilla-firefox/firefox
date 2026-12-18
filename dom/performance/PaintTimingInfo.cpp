/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "PaintTimingInfo.h"

#include "Performance.h"

namespace mozilla::dom {

DOMHighResTimeStamp PaintTimingInfo::PaintTime(
    Performance* aPerformance) const {
  return aPerformance->GetReducedTimePrecisionDOMHighRes(
      mRenderingUpdateEndTime);
}

Nullable<DOMHighResTimeStamp> PaintTimingInfo::GetPresentationTime(
    Performance* aPerformance) const {
  if (mPresentationTime.IsNull()) {
    return nullptr;
  }
  return aPerformance->GetReducedTimePrecisionDOMHighRes(mPresentationTime);
}

DOMHighResTimeStamp PaintTimingInfo::DefaultPaintTimestamp(
    Performance* aPerformance) const {
  return aPerformance->GetReducedTimePrecisionDOMHighRes(
      RawDefaultPaintTimestamp());
}

}  // namespace mozilla::dom
