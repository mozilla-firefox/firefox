/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef nsContainerFrameInlines_h_
#define nsContainerFrameInlines_h_

#include "nsContainerFrame.h"

static nscoord GetInlineIntrinsicISizeMarginBorderPadding(
    const nsContainerFrame* aFrame, mozilla::Side aSide) {
  const nsStyleMargin* const styleMargin = aFrame->StyleMargin();
  const nsStyleBorder* const styleBorder = aFrame->StyleBorder();
  const nsStylePadding* const stylePadding = aFrame->StylePadding();
  const auto anchorResolutionParams = AnchorPosResolutionParams::From(aFrame);

  const AnchorResolvedMargin margin =
      styleMargin->GetMargin(aSide, anchorResolutionParams);
  // clamp negative calc() to 0
  nscoord mbp = std::max(stylePadding->mPadding.Get(aSide).Resolve(0), 0);
  if (margin->IsLengthPercentage()) {
    mbp = NSCoordSaturatingAdd(mbp, margin->AsLengthPercentage().Resolve(0));
  } else {
    MOZ_ASSERT(margin->IsAuto(), "Didn't resolve anchor functions first?");
  }
  return NSCoordSaturatingAdd(mbp, styleBorder->GetComputedBorderWidth(aSide));
}

template <typename ISizeData, typename F>
void nsContainerFrame::DoInlineIntrinsicISize(ISizeData* aData,
                                              F& aHandleChildren) {
  using namespace mozilla;

  if (GetPrevInFlow()) {
    return;  // Already added.
  }

  const WritingMode wm = GetWritingMode();
  const Side startSide = wm.PhysicalSideForInlineAxis(LogicalEdge::Start);
  const Side endSide = wm.PhysicalSideForInlineAxis(LogicalEdge::End);

  // This goes at the beginning no matter how things are broken and how
  // messy the bidi situations are, since per CSS2.1 section 8.6
  // (implemented in bug 328168), the startSide border is always on the
  // first line.
  // This frame is a first-in-flow, but it might have a previous bidi
  // continuation, in which case that continuation should handle the startSide
  // border.
  // For box-decoration-break:clone we setup cloneMBP = startMBP + endMBP and
  // add that to each line.  For box-decoration-break:slice cloneMBP is zero.
  nscoord cloneMBP = 0;  // MBP = MarginPaddingBorder
  const bool sliceBreak =
      StyleBorder()->mBoxDecorationBreak == StyleBoxDecorationBreak::Slice;
  if (!GetPrevContinuation() || MOZ_UNLIKELY(!sliceBreak)) {
    const nscoord startMBP =
        GetInlineIntrinsicISizeMarginBorderPadding(this, startSide);
    if (MOZ_LIKELY(sliceBreak)) {
      aData->AddToCurrentLineSize(startMBP);
    } else {
      cloneMBP = startMBP;
    }
  }

  const nscoord endMBP =
      GetInlineIntrinsicISizeMarginBorderPadding(this, endSide);
  if (MOZ_UNLIKELY(!sliceBreak)) {
    cloneMBP = NSCoordSaturatingAdd(cloneMBP, endMBP);
    aData->AddToCurrentLineSize(cloneMBP);
  }

  const LineListIterator* savedLine = aData->mLine;
  nsIFrame* const savedLineContainer = aData->LineContainer();

  nsContainerFrame* lastInFlow;
  for (nsContainerFrame* nif = this; nif;
       nif = static_cast<nsContainerFrame*>(nif->GetNextInFlow())) {
    if (aData->mCurrentLine == 0) {
      aData->mCurrentLine = cloneMBP;
    }
    aHandleChildren(nif, aData);

    // After we advance to our next-in-flow, the stored line and line container
    // may no longer be correct. Just forget them.
    aData->mLine = nullptr;
    aData->SetLineContainer(nullptr);

    lastInFlow = nif;
  }

  aData->mLine = savedLine;
  aData->SetLineContainer(savedLineContainer);

  // This goes at the end no matter how things are broken and how
  // messy the bidi situations are, since per CSS2.1 section 8.6
  // (implemented in bug 328168), the endSide border is always on the
  // last line.
  // We reached the last-in-flow, but it might have a next bidi
  // continuation, in which case that continuation should handle
  // the endSide border.
  if (MOZ_LIKELY(!lastInFlow->GetNextContinuation() && sliceBreak)) {
    aData->AddToCurrentLineSize(endMBP);
  }
}

#endif  // nsContainerFrameInlines_h_
