/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_dom_PaintTimingInfo_h
#define mozilla_dom_PaintTimingInfo_h

#include "mozilla/Maybe.h"
#include "mozilla/TimeStamp.h"
#include "mozilla/dom/Nullable.h"
#include "mozilla/layers/LayersTypes.h"
#include "nsDOMNavigationTiming.h"
#include "nsISupportsImpl.h"

namespace mozilla::dom {

class Performance;

// https://w3c.github.io/paint-timing/#paint-timing-info
// One instance is created per paint and shared by every entry that paint
// produces. It holds no references to DOM objects, so it does not participate
// in cycle collection.
class PaintTimingInfo final {
 public:
  NS_INLINE_DECL_REFCOUNTING(PaintTimingInfo)

  // aTransactionId is the transaction that will composite this paint.
  PaintTimingInfo(const TimeStamp& aRenderingUpdateEndTime,
                  layers::TransactionId aTransactionId)
      : mRenderingUpdateEndTime(aRenderingUpdateEndTime),
        mTransactionId(aTransactionId) {}

  const TimeStamp& RenderingUpdateEndTime() const {
    return mRenderingUpdateEndTime;
  }

  layers::TransactionId TransactionId() const { return mTransactionId; }

  bool HasPresentationFeedback() const { return mHasPresentationFeedback; }

  // Records the outcome of presentation feedback for this paint, where
  // aPresentationTime can be null. Only the first call has an effect, so
  // entries that have already been queued never change.
  void SetPresentationFeedback(const TimeStamp& aPresentationTime) {
    if (mHasPresentationFeedback) {
      return;
    }
    mHasPresentationFeedback = true;
    mPresentationTime = aPresentationTime;
  }

  // Web-exposed values, with aPerformance's time precision reduction applied.
  // https://w3c.github.io/paint-timing/#dom-painttimingmixin-painttime
  DOMHighResTimeStamp PaintTime(Performance* aPerformance) const;
  // https://w3c.github.io/paint-timing/#dom-painttimingmixin-presentationtime
  Nullable<DOMHighResTimeStamp> GetPresentationTime(
      Performance* aPerformance) const;
  // https://w3c.github.io/paint-timing/#default-paint-timestamp
  DOMHighResTimeStamp DefaultPaintTimestamp(Performance* aPerformance) const;

  // The presentation time relative to aPerformance's time origin, coarsened as
  // the spec requires but without aPerformance's time precision reduction.
  // Nothing when no presentation time is known.
  Maybe<DOMHighResTimeStamp> CoarsenedPresentationTime(
      Performance* aPerformance) const;

 private:
  ~PaintTimingInfo() = default;

  const TimeStamp mRenderingUpdateEndTime;
  const layers::TransactionId mTransactionId;
  TimeStamp mPresentationTime;
  bool mHasPresentationFeedback = false;
};

}  // namespace mozilla::dom

#endif  // mozilla_dom_PaintTimingInfo_h
