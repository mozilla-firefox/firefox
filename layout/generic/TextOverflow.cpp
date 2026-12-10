/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "TextOverflow.h"

#include <algorithm>
#include <tuple>

// Please maintain alphabetical order below
#include "TextDrawTarget.h"
#include "gfxContext.h"
#include "mozilla/PresShell.h"
#include "mozilla/ScrollContainerFrame.h"
#include "mozilla/dom/Selection.h"
#include "nsBlockFrame.h"
#include "nsCaret.h"
#include "nsContentUtils.h"
#include "nsFontMetrics.h"
#include "nsIFrameInlines.h"
#include "nsLayoutUtils.h"
#include "nsPresContext.h"
#include "nsRect.h"
#include "nsTextFrame.h"

using mozilla::layout::TextDrawTarget;

namespace mozilla::css {

static already_AddRefed<gfxTextRun> MakeEllipsisTextRun(nsIFrame* aFrame) {
  RefPtr<nsFontMetrics> fm =
      nsLayoutUtils::GetInflatedFontMetricsForFrame(aFrame);
  UniquePtr<gfxContext> ctx =
      aFrame->PresShell()->CreateReferenceRenderingContext();
  return fm->GetThebesFontGroup()->MakeEllipsisTextRun(
      aFrame->PresContext()->AppUnitsPerDevPixel(),
      nsLayoutUtils::GetTextRunOrientFlagsForStyle(aFrame->Style()),
      ctx->GetDrawTarget());
}

static nsIFrame* GetSelfOrNearestBlock(nsIFrame* aFrame) {
  MOZ_ASSERT(aFrame);
  return aFrame->IsBlockFrameOrSubclass()
             ? aFrame
             : nsLayoutUtils::FindNearestBlockAncestor(aFrame);
}

// Return true if the frame is an atomic inline-level element.
// It's not supposed to be called for block frames since we never
// process block descendants for text-overflow.
static bool IsAtomicElement(nsIFrame* aFrame, LayoutFrameType aFrameType) {
  MOZ_ASSERT(!aFrame->IsBlockFrameOrSubclass() || !aFrame->IsBlockOutside(),
             "unexpected block frame");
  MOZ_ASSERT(aFrameType != LayoutFrameType::Placeholder,
             "unexpected placeholder frame");
  return !aFrame->IsLineParticipant();
}

static bool IsFullyClipped(nsTextFrame* aFrame, nscoord aLeft, nscoord aRight,
                           nscoord* aSnappedLeft, nscoord* aSnappedRight) {
  *aSnappedLeft = aLeft;
  *aSnappedRight = aRight;
  if (aLeft <= 0 && aRight <= 0) {
    return false;
  }
  return !aFrame->MeasureCharClippedText(aLeft, aRight, aSnappedLeft,
                                         aSnappedRight);
}

static bool IsInlineAxisOverflowVisible(nsBlockFrame& aFrame) {
  nsIFrame* f = &aFrame;
  while (f && f->Style()->IsAnonBox() && !f->IsScrollContainerFrame()) {
    f = f->GetParent();
  }
  if (!f) {
    return true;
  }
  auto overflow = aFrame.GetWritingMode().IsVertical()
                      ? f->StyleDisplay()->mOverflowY
                      : f->StyleDisplay()->mOverflowX;
  return overflow == StyleOverflow::Visible;
}

static Maybe<nsRect> ClipMarker(const nsRect& aContentArea,
                                const nsRect& aMarkerRect) {
  nscoord rightOverflow = aMarkerRect.XMost() - aContentArea.XMost();
  nsRect markerRect = aMarkerRect;
  if (rightOverflow > 0) {
    // Marker overflows on the right side (content width < marker width).
    markerRect.width -= rightOverflow;
    return Some(markerRect);
  }
  nscoord leftOverflow = aContentArea.x - aMarkerRect.x;
  if (leftOverflow > 0) {
    // Marker overflows on the left side
    markerRect.width -= leftOverflow;
    markerRect.x += leftOverflow;
    return Some(markerRect);
  }
  return Nothing();
}

static void InflateIStart(WritingMode aWM, LogicalRect* aRect, nscoord aDelta) {
  nscoord iend = aRect->IEnd(aWM);
  aRect->IStart(aWM) -= aDelta;
  aRect->ISize(aWM) = std::max(iend - aRect->IStart(aWM), 0);
}

static void InflateIEnd(WritingMode aWM, LogicalRect* aRect, nscoord aDelta) {
  aRect->ISize(aWM) = std::max(aRect->ISize(aWM) + aDelta, 0);
}

static bool IsFrameDescendantOfAny(
    nsIFrame* aChild, const TextOverflow::FrameHashtable& aSetOfFrames,
    nsIFrame* aCommonAncestor) {
  for (nsIFrame* f = aChild; f && f != aCommonAncestor;
       f = nsLayoutUtils::GetCrossDocParentFrameInProcess(f)) {
    if (aSetOfFrames.Contains(f)) {
      return true;
    }
  }
  return false;
}

class nsDisplayTextOverflowMarker final : public nsPaintedDisplayItem {
  using imgDrawingParams = mozilla::image::imgDrawingParams;

 public:
  nsDisplayTextOverflowMarker(nsDisplayListBuilder* aBuilder, nsIFrame* aFrame,
                              const nsRect& aRect, nscoord aAscent,
                              const nsAtom* aString, gfxTextRun* aTextRun)
      : nsPaintedDisplayItem(aBuilder, aFrame),
        mRect(aRect),
        mString(aString),
        mAscent(aAscent),
        mTextRun(aTextRun) {
    MOZ_COUNT_CTOR(nsDisplayTextOverflowMarker);
  }

  MOZ_COUNTED_DTOR_FINAL(nsDisplayTextOverflowMarker)

  virtual nsRect GetBounds(nsDisplayListBuilder* aBuilder,
                           bool* aSnap) const override {
    *aSnap = false;
    return nsLayoutUtils::GetTextShadowRectsUnion(mRect, mFrame);
  }

  nsRect GetComponentAlphaBounds(
      nsDisplayListBuilder* aBuilder) const override {
    if (gfxPlatform::GetPlatform()->RespectsFontStyleSmoothing()) {
      // On OS X, web authors can turn off subpixel text rendering using the
      // CSS property -moz-osx-font-smoothing. If they do that, we don't need
      // to use component alpha layers for the affected text.
      if (mFrame->StyleFont()->mFont.smoothing ==
          mozilla::StyleFontSmoothing::Grayscale) {
        return nsRect();
      }
    }
    bool snap;
    return GetBounds(aBuilder, &snap);
  }

  void Paint(nsDisplayListBuilder* aBuilder, gfxContext* aCtx) override;

  WebRenderCommandsResult CreateWebRenderCommands(
      mozilla::wr::DisplayListBuilder& aBuilder,
      mozilla::wr::IpcResourceUpdateQueue& aResources,
      const StackingContextHelper& aSc,
      layers::RenderRootStateManager* aManager,
      nsDisplayListBuilder* aDisplayListBuilder) override;

  NS_DISPLAY_DECL_NAME("TextOverflow", TYPE_TEXT_OVERFLOW)
 private:
  nsRect mRect;  // in reference frame coordinates
  RefPtr<const nsAtom> mString;
  nscoord mAscent;              // baseline for the marker text in mRect
  RefPtr<gfxTextRun> mTextRun;  // precached textrun, if available
};

static void PaintMarkerText(gfxContext* aCtx, nsIFrame* aBlock,
                            const TextOverflow::LineMarker& aMarker,
                            image::imgDrawingParams& aImgParams,
                            const nsPoint& aOffsetFromRect) {
  WritingMode wm = aBlock->GetWritingMode();
  nsPoint pt(aMarker.mRect.x, aMarker.mRect.y);
  if (wm.IsVertical()) {
    if (wm.IsVerticalLR()) {
      pt.x = NSToCoordFloor(nsLayoutUtils::GetMaybeSnappedBaselineX(
          aBlock, aCtx, pt.x, aMarker.mAscent));
    } else {
      pt.x = NSToCoordFloor(nsLayoutUtils::GetMaybeSnappedBaselineX(
          aBlock, aCtx, pt.x + aMarker.mRect.width, -aMarker.mAscent));
    }
  } else {
    pt.y = NSToCoordFloor(nsLayoutUtils::GetMaybeSnappedBaselineY(
        aBlock, aCtx, pt.y, aMarker.mAscent));
  }
  pt += aOffsetFromRect;

  if (aMarker.mTextRun) {
    gfx::Point gfxPt(pt.x, pt.y);
    auto* paletteValueSet = aBlock->PresContext()->GetFontPaletteValueSet();
    aMarker.mTextRun->Draw(gfxTextRun::Range(aMarker.mTextRun), gfxPt,
                           gfxTextRun::DrawParams(aCtx, paletteValueSet),
                           aImgParams);
    return;
  }

  if (!aMarker.mString) [[unlikely]] {
    // Text-run allocation might've failed, in which case well...
    return;
  }

  RefPtr<nsFontMetrics> fm =
      nsLayoutUtils::GetInflatedFontMetricsForFrame(aBlock);
  nsDependentAtomString str16(aMarker.mString);
  nsLayoutUtils::DrawString(aBlock, *fm, aCtx, str16.get(), str16.Length(), pt);
}

namespace {
struct ShadowCallbackData {
  nsIFrame* mBlock;
  const TextOverflow::LineMarker& mMarker;
};
}  // namespace

static void PaintTextShadowCallback(gfxContext* aCtx,
                                    image::imgDrawingParams& aImgParams,
                                    const nsPoint& aShadowOffset,
                                    const nscolor& aShadowColor, void* aData) {
  const auto& data = *static_cast<const ShadowCallbackData*>(aData);
  PaintMarkerText(aCtx, data.mBlock, data.mMarker, aImgParams, aShadowOffset);
}

/* static */
void TextOverflow::PaintMarker(gfxContext& aCtx, nsIFrame* aBlock,
                               const LineMarker& aMarker,
                               const nsRect& aDirtyRect, uint32_t aImageFlags) {
  nscolor foregroundColor =
      nsLayoutUtils::GetTextColor(aBlock, &nsStyleText::mWebkitTextFillColor);
  image::imgDrawingParams imgParams(aImageFlags);
  ShadowCallbackData data{aBlock, aMarker};

  // Paint the text-shadows for the overflow marker
  nsLayoutUtils::PaintTextShadow(aBlock, &aCtx, imgParams, aMarker.mRect,
                                 aDirtyRect, foregroundColor,
                                 PaintTextShadowCallback, &data);
  aCtx.SetColor(gfx::sRGBColor::FromABGR(foregroundColor));
  PaintMarkerText(&aCtx, aBlock, aMarker, imgParams, nsPoint(0, 0));
}

void nsDisplayTextOverflowMarker::Paint(nsDisplayListBuilder* aBuilder,
                                        gfxContext* aCtx) {
  const TextOverflow::LineMarker marker{mRect, Nothing(), mAscent,
                                        mString.get(), mTextRun.get()};
  TextOverflow::PaintMarker(*aCtx, mFrame, marker, GetPaintRect(aBuilder, aCtx),
                            aBuilder->GetImageDecodeFlags());
}

WebRenderCommandsResult nsDisplayTextOverflowMarker::CreateWebRenderCommands(
    mozilla::wr::DisplayListBuilder& aBuilder,
    mozilla::wr::IpcResourceUpdateQueue& aResources,
    const StackingContextHelper& aSc, layers::RenderRootStateManager* aManager,
    nsDisplayListBuilder* aDisplayListBuilder) {
  bool snap;
  nsRect bounds = GetBounds(aDisplayListBuilder, &snap);
  if (bounds.IsEmpty()) {
    return Ok();
  }

  // Run the rendering algorithm to capture the glyphs and shadows
  auto textDrawer = MakeRefPtr<TextDrawTarget>(
      aBuilder, aResources, aSc, aManager, mFrame, BackfaceIsHidden(), bounds);
  MOZ_ASSERT(textDrawer->IsValid());
  if (!textDrawer->IsValid()) {
    return Err("text draw target is invalid");
  }
  gfxContext captureCtx(textDrawer);
  Paint(aDisplayListBuilder, &captureCtx);
  textDrawer->TerminateShadows();

  if (!textDrawer->Finish()) {
    return Err("text drawer could not emit all glyph commands");
  }

  return Ok();
}

TextOverflow::TextOverflow(nsBlockFrame* aBlockFrame)
    : mContentArea(aBlockFrame->GetWritingMode(),
                   aBlockFrame->GetContentRectRelativeToSelf(),
                   aBlockFrame->GetSize()),
      mBlock(aBlockFrame),
      mScrollContainerFrame(
          nsLayoutUtils::GetScrollContainerFrameFor(aBlockFrame)),
      mBlockSize(aBlockFrame->GetSize()),
      mBlockWM(aBlockFrame->GetWritingMode()),
      mCanHaveInlineAxisScrollbar(false),
      mAdjustForPixelSnapping(false) {
  if (mScrollContainerFrame) {
    auto scrollbarStyle =
        mBlockWM.IsVertical()
            ? mScrollContainerFrame->GetScrollStyles().mVertical
            : mScrollContainerFrame->GetScrollStyles().mHorizontal;
    mCanHaveInlineAxisScrollbar = scrollbarStyle != StyleOverflow::Hidden;
    if (!mAdjustForPixelSnapping) {
      // Scrolling to the end position can leave some text still overflowing due
      // to pixel snapping behaviour in our scrolling code.
      mAdjustForPixelSnapping = mCanHaveInlineAxisScrollbar;
    }
    // Use a null containerSize to convert a vector from logical to physical.
    const nsSize nullContainerSize;
    mContentArea.MoveBy(
        mBlockWM,
        LogicalPoint(mBlockWM, mScrollContainerFrame->GetScrollPosition(),
                     nullContainerSize));
  }
  StyleDirection direction = aBlockFrame->StyleVisibility()->mDirection;
  const nsStyleTextReset* style = aBlockFrame->StyleTextReset();

  const auto& textOverflow = style->mTextOverflow;
  bool shouldToggleDirection =
      textOverflow.sides_are_logical && (direction == StyleDirection::Rtl);
  const auto& leftSide =
      shouldToggleDirection ? textOverflow.second : textOverflow.first;
  const auto& rightSide =
      shouldToggleDirection ? textOverflow.first : textOverflow.second;

  if (mBlockWM.IsBidiLTR()) {
    mIStart.Init(leftSide);
    mIEnd.Init(rightSide);
  } else {
    mIStart.Init(rightSide);
    mIEnd.Init(leftSide);
  }
  // The left/right marker string is setup in ExamineLineFrames when a line
  // has overflow on that side.
}

LogicalRect TextOverflow::GetLogicalScrollableOverflowRectRelativeToBlock(
    nsIFrame* aFrame) const {
  return LogicalRect(
      mBlockWM, aFrame->ScrollableOverflowRect() + aFrame->GetOffsetTo(mBlock),
      mBlockSize);
}

/* static */
UniquePtr<TextOverflow> TextOverflow::WillProcessLines(
    nsDisplayListBuilder* aBuilder, nsBlockFrame* aBlockFrame) {
  // Ignore text-overflow and -webkit-line-clamp for event and frame visibility
  // processing.
  if (aBuilder->IsForEventDelivery() || aBuilder->IsForFrameVisibility()) {
    return nullptr;
  }
  return WillProcessLines(aBlockFrame);
}

/* static */
UniquePtr<TextOverflow> TextOverflow::WillProcessLines(
    nsBlockFrame* aBlockFrame) {
  if (!CanHaveOverflowMarkers(aBlockFrame)) {
    return nullptr;
  }
  ScrollContainerFrame* scrollContainerFrame =
      nsLayoutUtils::GetScrollContainerFrameFor(aBlockFrame);
  if (scrollContainerFrame && scrollContainerFrame->IsTransformingByAPZ()) {
    // If the APZ is actively scrolling this, don't bother with markers.
    return nullptr;
  }
  return UniquePtr<TextOverflow>(new TextOverflow(aBlockFrame));
}

void TextOverflow::ExamineFrameSubtree(nsIFrame* aFrame,
                                       const LogicalRect& aContentArea,
                                       const LogicalRect& aInsideMarkersArea,
                                       FrameHashtable* aFramesToHide,
                                       AlignmentEdges* aAlignmentEdges,
                                       bool* aFoundVisibleTextOrAtomic,
                                       InnerClipEdges* aClippedMarkerEdges) {
  const LayoutFrameType frameType = aFrame->Type();
  if (frameType == LayoutFrameType::Br ||
      frameType == LayoutFrameType::Placeholder) {
    return;
  }
  const bool isAtomic = IsAtomicElement(aFrame, frameType);
  if (aFrame->StyleVisibility()->IsVisible()) {
    LogicalRect childRect =
        GetLogicalScrollableOverflowRectRelativeToBlock(aFrame);
    bool overflowIStart =
        childRect.IStart(mBlockWM) < aContentArea.IStart(mBlockWM);
    bool overflowIEnd = childRect.IEnd(mBlockWM) > aContentArea.IEnd(mBlockWM);
    if (overflowIStart) {
      mIStart.mHasOverflow = true;
    }
    if (overflowIEnd) {
      mIEnd.mHasOverflow = true;
    }
    if (isAtomic && ((mIStart.mActive && overflowIStart) ||
                     (mIEnd.mActive && overflowIEnd))) {
      aFramesToHide->Insert(aFrame);
    } else if (isAtomic || frameType == LayoutFrameType::Text) {
      AnalyzeMarkerEdges(aFrame, frameType, aInsideMarkersArea, aFramesToHide,
                         aAlignmentEdges, aFoundVisibleTextOrAtomic,
                         aClippedMarkerEdges);
    }
  }
  if (isAtomic) {
    return;
  }

  for (nsIFrame* child : aFrame->PrincipalChildList()) {
    ExamineFrameSubtree(child, aContentArea, aInsideMarkersArea, aFramesToHide,
                        aAlignmentEdges, aFoundVisibleTextOrAtomic,
                        aClippedMarkerEdges);
  }
}

void TextOverflow::AnalyzeMarkerEdges(nsIFrame* aFrame,
                                      LayoutFrameType aFrameType,
                                      const LogicalRect& aInsideMarkersArea,
                                      FrameHashtable* aFramesToHide,
                                      AlignmentEdges* aAlignmentEdges,
                                      bool* aFoundVisibleTextOrAtomic,
                                      InnerClipEdges* aClippedMarkerEdges) {
  MOZ_ASSERT(aFrameType == LayoutFrameType::Text ||
             IsAtomicElement(aFrame, aFrameType));
  LogicalRect borderRect(mBlockWM,
                         nsRect(aFrame->GetOffsetTo(mBlock), aFrame->GetSize()),
                         mBlockSize);
  nscoord istartOverlap = std::max(
      aInsideMarkersArea.IStart(mBlockWM) - borderRect.IStart(mBlockWM), 0);
  nscoord iendOverlap = std::max(
      borderRect.IEnd(mBlockWM) - aInsideMarkersArea.IEnd(mBlockWM), 0);
  bool insideIStartEdge =
      aInsideMarkersArea.IStart(mBlockWM) <= borderRect.IEnd(mBlockWM);
  bool insideIEndEdge =
      borderRect.IStart(mBlockWM) <= aInsideMarkersArea.IEnd(mBlockWM);

  if (istartOverlap > 0) {
    aClippedMarkerEdges->AccumulateIStart(mBlockWM, borderRect);
    if (!mIStart.mActive) {
      istartOverlap = 0;
    }
  }
  if (iendOverlap > 0) {
    aClippedMarkerEdges->AccumulateIEnd(mBlockWM, borderRect);
    if (!mIEnd.mActive) {
      iendOverlap = 0;
    }
  }

  if ((istartOverlap > 0 && insideIStartEdge) ||
      (iendOverlap > 0 && insideIEndEdge)) {
    if (aFrameType == LayoutFrameType::Text) {
      auto textFrame = static_cast<nsTextFrame*>(aFrame);
      if ((aInsideMarkersArea.IStart(mBlockWM) <
           aInsideMarkersArea.IEnd(mBlockWM)) &&
          textFrame->HasNonSuppressedText()) {
        // a clipped text frame and there is some room between the markers
        nscoord snappedIStart, snappedIEnd;
        bool isFullyClipped =
            mBlockWM.IsBidiLTR()
                ? IsFullyClipped(textFrame, istartOverlap, iendOverlap,
                                 &snappedIStart, &snappedIEnd)
                : IsFullyClipped(textFrame, iendOverlap, istartOverlap,
                                 &snappedIEnd, &snappedIStart);
        if (!isFullyClipped) {
          LogicalRect snappedRect = borderRect;
          if (istartOverlap > 0) {
            snappedRect.IStart(mBlockWM) += snappedIStart;
            snappedRect.ISize(mBlockWM) -= snappedIStart;
          }
          if (iendOverlap > 0) {
            snappedRect.ISize(mBlockWM) -= snappedIEnd;
          }
          aAlignmentEdges->AccumulateInner(mBlockWM, snappedRect);
          *aFoundVisibleTextOrAtomic = true;
        }
      }
    } else {
      aFramesToHide->Insert(aFrame);
    }
  } else if (!insideIStartEdge || !insideIEndEdge) {
    // frame is outside
    if (!insideIStartEdge) {
      aAlignmentEdges->AccumulateOuter(mBlockWM, borderRect);
    }
    if (IsAtomicElement(aFrame, aFrameType)) {
      aFramesToHide->Insert(aFrame);
    }
  } else {
    // frame is inside
    aAlignmentEdges->AccumulateInner(mBlockWM, borderRect);
    if (aFrameType == LayoutFrameType::Text) {
      auto textFrame = static_cast<nsTextFrame*>(aFrame);
      if (textFrame->HasNonSuppressedText()) {
        *aFoundVisibleTextOrAtomic = true;
      }
    } else {
      *aFoundVisibleTextOrAtomic = true;
    }
  }
}

LogicalRect TextOverflow::ExamineLineFrames(nsLineBox* aLine,
                                            FrameHashtable* aFramesToHide,
                                            AlignmentEdges* aAlignmentEdges) {
  // No ellipsing for 'clip' style except for line-clamp containers.
  bool suppressIStart = mIStart.IsIStartSuppressed();
  bool suppressIEnd = mIEnd.IsIEndSuppressed();
  if (mCanHaveInlineAxisScrollbar) {
    LogicalPoint pos(mBlockWM, mScrollContainerFrame->GetScrollPosition(),
                     mBlockSize);
    LogicalRect scrollRange(mBlockWM, mScrollContainerFrame->GetScrollRange(),
                            mBlockSize);
    // No ellipsing when nothing to scroll to on that side (this includes
    // overflow:auto that doesn't trigger a horizontal scrollbar).
    if (pos.I(mBlockWM) <= scrollRange.IStart(mBlockWM)) {
      suppressIStart = true;
    }
    if (pos.I(mBlockWM) >= scrollRange.IEnd(mBlockWM)) {
      // Except that we always want to display a -webkit-line-clamp ellipsis.
      if (!mIEnd.HasBlockEllipsis()) {
        suppressIEnd = true;
      }
    }
  }

  LogicalRect contentArea = mContentArea;
  bool snapStart = true, snapEnd = true;
  nscoord startEdge, endEdge;
  if (aLine->GetFloatEdges(&startEdge, &endEdge)) {
    // Narrow the |contentArea| to account for any floats on this line, and
    // don't bother with the snapping quirk on whichever side(s) we narrow.
    nscoord delta = endEdge - contentArea.IEnd(mBlockWM);
    if (delta < 0) {
      nscoord newSize = contentArea.ISize(mBlockWM) + delta;
      contentArea.ISize(mBlockWM) = std::max(nscoord(0), newSize);
      snapEnd = false;
    }
    delta = startEdge - contentArea.IStart(mBlockWM);
    if (delta > 0) {
      contentArea.IStart(mBlockWM) = startEdge;
      nscoord newSize = contentArea.ISize(mBlockWM) - delta;
      contentArea.ISize(mBlockWM) = std::max(nscoord(0), newSize);
      snapStart = false;
    }
  }
  // Save the non-snapped area since that's what we want to use when placing
  // the markers (our return value).  The snapped area is only for analysis.
  LogicalRect nonSnappedContentArea = contentArea;
  if (mAdjustForPixelSnapping) {
    const nscoord scrollAdjust = mBlock->PresContext()->AppUnitsPerDevPixel();
    if (snapStart) {
      InflateIStart(mBlockWM, &contentArea, scrollAdjust);
    }
    if (snapEnd) {
      InflateIEnd(mBlockWM, &contentArea, scrollAdjust);
    }
  }

  LogicalRect lineRect(mBlockWM, aLine->ScrollableOverflowRect(), mBlockSize);
  const bool istartWantsMarker =
      !suppressIStart &&
      lineRect.IStart(mBlockWM) < contentArea.IStart(mBlockWM);
  const bool iendWantsTextOverflowMarker =
      !suppressIEnd && lineRect.IEnd(mBlockWM) > contentArea.IEnd(mBlockWM);
  const bool iendWantsBlockEllipsisMarker =
      !suppressIEnd && mIEnd.HasBlockEllipsis();
  const bool iendWantsMarker =
      iendWantsTextOverflowMarker || iendWantsBlockEllipsisMarker;
  if (!istartWantsMarker && !iendWantsMarker) {
    // We don't need any markers on this line.
    return nonSnappedContentArea;
  }

  int pass = 0;
  bool retryEmptyLine = true;
  bool guessIStart = istartWantsMarker;
  bool guessIEnd = iendWantsMarker;
  mIStart.mActive = istartWantsMarker;
  mIEnd.mActive = iendWantsMarker;
  mIStart.mEdgeAligned = mCanHaveInlineAxisScrollbar && istartWantsMarker;
  mIEnd.mEdgeAligned =
      mCanHaveInlineAxisScrollbar && iendWantsTextOverflowMarker;
  bool clippedIStartMarker = false;
  bool clippedIEndMarker = false;
  do {
    aAlignmentEdges->mIEndOuter.reset();
    // Setup marker strings as needed.
    if (guessIStart) {
      mIStart.SetupString(mBlock);
    }
    if (guessIEnd) {
      mIEnd.SetupString(mBlock);
    }

    // If there is insufficient space for both markers then keep the one on the
    // end side per the block's 'direction'.
    nscoord istartMarkerISize = mIStart.mActive ? mIStart.mISize : 0;
    nscoord iendMarkerISize = mIEnd.mActive ? mIEnd.mISize : 0;
    if (istartMarkerISize && iendMarkerISize &&
        istartMarkerISize + iendMarkerISize > contentArea.ISize(mBlockWM)) {
      istartMarkerISize = 0;
    }

    // Calculate the area between the potential markers aligned at the
    // block's edge.
    LogicalRect insideMarkersArea = nonSnappedContentArea;
    if (guessIStart) {
      InflateIStart(mBlockWM, &insideMarkersArea, -istartMarkerISize);
    }
    if (guessIEnd) {
      InflateIEnd(mBlockWM, &insideMarkersArea, -iendMarkerISize);
    }

    // Analyze the frames on aLine for the overflow situation at the content
    // edges and at the edges of the area between the markers.
    bool foundVisibleTextOrAtomic = false;
    InnerClipEdges clippedMarkerEdges;
    for (nsIFrame* child : aLine->ChildFrames()) {
      ExamineFrameSubtree(child, contentArea, insideMarkersArea, aFramesToHide,
                          aAlignmentEdges, &foundVisibleTextOrAtomic,
                          &clippedMarkerEdges);
    }
    if (!foundVisibleTextOrAtomic && retryEmptyLine) {
      aAlignmentEdges->mAssignedInner = false;
      aFramesToHide->Clear();
      pass = -1;
      if (mIStart.IsNeeded() && mIStart.mActive && !clippedIStartMarker) {
        if (clippedMarkerEdges.mAssignedIStart &&
            clippedMarkerEdges.mIStart >
                nonSnappedContentArea.IStart(mBlockWM)) {
          mIStart.mISize = clippedMarkerEdges.mIStart -
                           nonSnappedContentArea.IStart(mBlockWM);
          NS_ASSERTION(mIStart.mISize < mIStart.mIntrinsicISize,
                       "clipping a marker should make it strictly smaller");
          clippedIStartMarker = true;
        } else {
          mIStart.mActive = guessIStart = false;
        }
        continue;
      }
      if (mIEnd.IsNeeded() && mIEnd.mActive && !clippedIEndMarker) {
        if (clippedMarkerEdges.mAssignedIEnd &&
            nonSnappedContentArea.IEnd(mBlockWM) > clippedMarkerEdges.mIEnd) {
          mIEnd.mISize =
              nonSnappedContentArea.IEnd(mBlockWM) - clippedMarkerEdges.mIEnd;
          NS_ASSERTION(mIEnd.mISize < mIEnd.mIntrinsicISize,
                       "clipping a marker should make it strictly smaller");
          clippedIEndMarker = true;
        } else {
          mIEnd.mActive = guessIEnd = false;
        }
        continue;
      }
      // The line simply has no visible content even without markers,
      // so examine the line again without suppressing markers.
      retryEmptyLine = false;
      mIStart.mISize = mIStart.mIntrinsicISize;
      mIStart.mActive = guessIStart = istartWantsMarker;
      mIEnd.mISize = mIEnd.mIntrinsicISize;
      mIEnd.mActive = guessIEnd = iendWantsMarker;
      // Clip the block ellipsis only when there is out-of-view content to align
      // it to, rather than a genuinely empty line.
      if (mIEnd.IsNeeded() && mIEnd.mActive && mIEnd.HasBlockEllipsis() &&
          aAlignmentEdges->mIEndOuter) {
        NS_ASSERTION(nonSnappedContentArea.IStart(mBlockWM) >
                         *aAlignmentEdges->mIEndOuter,
                     "Expected the alignment edge for the out of view content "
                     "to be before the start of the content area");
        mIEnd.mISize = std::max(
            mIEnd.mIntrinsicISize - (nonSnappedContentArea.IStart(mBlockWM) -
                                     *aAlignmentEdges->mIEndOuter),
            0);
      }
      continue;
    }
    if (guessIStart == (mIStart.mActive && mIStart.IsNeeded()) &&
        guessIEnd == (mIEnd.mActive && mIEnd.IsNeeded())) {
      break;
    } else {
      guessIStart = mIStart.mActive && mIStart.IsNeeded();
      guessIEnd = mIEnd.mActive && mIEnd.IsNeeded();
      const auto* blockEllipsis = mIEnd.mBlockEllipsis;
      mIStart.Reset();
      mIEnd.Reset();
      mIEnd.mBlockEllipsis = blockEllipsis;
      aFramesToHide->Clear();
    }
    NS_ASSERTION(pass == 0, "2nd pass should never guess wrong");
  } while (++pass != 2);
  if (!istartWantsMarker || !mIStart.mActive) {
    mIStart.Reset();
  }
  if (!iendWantsMarker || !mIEnd.mActive) {
    mIEnd.Reset();
  }
  return nonSnappedContentArea;
}

void TextOverflow::ProcessLine(nsDisplayListBuilder* aBuilder,
                               const nsDisplayListSet& aLists, nsLineBox* aLine,
                               uint32_t aLineNumber) {
  Maybe<LineResult> result = ProcessLine(aLine, aLineNumber);
  if (!result) {
    return;
  }
  // Clip and remove display items as needed at the final marker edges.
  nsDisplayList* lists[] = {aLists.Content(), aLists.PositionedDescendants()};
  for (auto& list : lists) {
    PruneDisplayListContents(aBuilder, list, *result);
  }
  AppendMarkerItems(aBuilder, *result);
}

auto TextOverflow::ProcessLine(nsLineBox* aLine, uint32_t aLineNumber)
    -> Maybe<LineResult> {
  if (mIStart.mTextOverflowStyle->IsClip() &&
      mIEnd.mTextOverflowStyle->IsClip() && !aLine->HasLineClampEllipsis()) {
    return Nothing();
  }

  mIStart.Reset();
  mIStart.mActive = !mIStart.mTextOverflowStyle->IsClip();
  mIEnd.Reset();
  Maybe<Marker> prevIEnd;
  if (aLine->HasLineClampEllipsis()) {
    prevIEnd = Some(mIEnd);
    mIEnd.mBlockEllipsis = mBlock->GetLineClampBlockEllipsis();
    // Force mIEnd to be recomputed for this line, since we now have a block
    // ellipsis.
    mIEnd.mInitialized = false;
  }
  mIEnd.mActive = !mIEnd.IsIEndSuppressed();

  Maybe<LineResult> result(std::in_place, LogicalRect(mBlockWM));
  AlignmentEdges alignmentEdges;
  const LogicalRect contentArea =
      ExamineLineFrames(aLine, &result->mFramesToHide, &alignmentEdges);
  bool needIStart = mIStart.IsNeeded();
  bool needIEnd = mIEnd.IsNeeded();
  if (!needIStart && !needIEnd) {
    return Nothing();
  }
  NS_ASSERTION(!mIStart.IsIStartSuppressed() || !needIStart,
               "left marker when not needed");
  NS_ASSERTION(!mIEnd.IsIEndSuppressed() || !needIEnd,
               "right marker when not needed");

  // If there is insufficient space for both markers then keep the one on the
  // end side per the block's 'direction'.
  if (needIStart && needIEnd &&
      mIStart.mISize + mIEnd.mISize > contentArea.ISize(mBlockWM)) {
    needIStart = false;
  }
  LogicalRect insideMarkersArea = contentArea;
  if (needIStart) {
    InflateIStart(mBlockWM, &insideMarkersArea, -mIStart.mISize);
  }
  if (needIEnd) {
    InflateIEnd(mBlockWM, &insideMarkersArea, -mIEnd.mISize);
  }

  if (alignmentEdges.mAssignedInner) {
    if (mIStart.mEdgeAligned) {
      alignmentEdges.mIStart = insideMarkersArea.IStart(mBlockWM);
    }
    if (mIEnd.mEdgeAligned) {
      alignmentEdges.mIEnd = insideMarkersArea.IEnd(mBlockWM);
    }
    LogicalRect alignmentRect(mBlockWM, alignmentEdges.mIStart,
                              insideMarkersArea.BStart(mBlockWM),
                              alignmentEdges.ISize(), 1);
    insideMarkersArea.IntersectRect(insideMarkersArea, alignmentRect);
  } else {
    // Place the block ellipsis next to scrolled-out-of-view content, or at the
    // line's start if there is no content to align it to.
    if (mIEnd.HasBlockEllipsis()) {
      insideMarkersArea = LogicalRect(
          mBlockWM, alignmentEdges.mIEndOuter.valueOr(aLine->IStart()),
          insideMarkersArea.BStart(mBlockWM), 0, 1);
    }
  }

  result->mInsideMarkersArea = insideMarkersArea;
  result->mClipIStart = mIStart.IsNeeded();
  result->mClipIEnd = mIEnd.IsNeeded();
  result->mMarkers = CreateMarkers(aLine, needIStart, needIEnd,
                                   insideMarkersArea, contentArea, aLineNumber);
  if (prevIEnd) {
    // Restore previous mIEnd since we've painted the block ellipsis and may
    // need the text-overflow marker for subsequent lines.
    mIEnd = prevIEnd.extract();
  }
  return result;
}

bool TextOverflow::IsHidden(const LineResult& aResult, nsIFrame* aFrame) const {
  return IsFrameDescendantOfAny(aFrame, aResult.mFramesToHide, mBlock);
}

bool TextOverflow::NearestBlockIsTextOverflowFrame(nsIFrame* aFrame) const {
  return GetSelfOrNearestBlock(aFrame) == mBlock;
}

std::pair<nscoord, nscoord> TextOverflow::GetTextVisEdges(
    const LineResult& aResult, nsIFrame* aFrame) const {
  LogicalRect rect = GetLogicalScrollableOverflowRectRelativeToBlock(aFrame);
  const LogicalRect& area = aResult.mInsideMarkersArea;
  nscoord istart = 0;
  nscoord iend = 0;
  if (aResult.mClipIStart) {
    istart = std::max(area.IStart(mBlockWM) - rect.IStart(mBlockWM), 0);
  }
  if (aResult.mClipIEnd) {
    iend = std::max(rect.IEnd(mBlockWM) - area.IEnd(mBlockWM), 0);
  }
  if (!mBlockWM.IsBidiLTR()) {
    std::swap(istart, iend);
  }
  return {istart, iend};
}

void TextOverflow::PruneDisplayListContents(nsDisplayListBuilder* aBuilder,
                                            nsDisplayList* aList,
                                            const LineResult& aResult) {
  for (nsDisplayItem* item : aList->TakeItems()) {
    nsIFrame* itemFrame = item->Frame();
    if (IsHidden(aResult, itemFrame)) {
      item->Destroy(aBuilder);
      continue;
    }

    nsDisplayList* wrapper = item->GetSameCoordinateSystemChildren();
    if (wrapper) {
      if (!itemFrame || NearestBlockIsTextOverflowFrame(itemFrame)) {
        PruneDisplayListContents(aBuilder, wrapper, aResult);
      }
    }

    nsDisplayText* textItem =
        itemFrame ? nsDisplayText::CheckCast(item) : nullptr;
    if (textItem && NearestBlockIsTextOverflowFrame(itemFrame)) {
      std::tie(textItem->VisIStartEdge(), textItem->VisIEndEdge()) =
          GetTextVisEdges(aResult, itemFrame);
    }

    aList->AppendToTop(item);
  }
}

/* static */
bool TextOverflow::HasClippedTextOverflow(nsIFrame* aBlockFrame) {
  const nsStyleTextReset* style = aBlockFrame->StyleTextReset();
  return style->mTextOverflow.first.IsClip() &&
         style->mTextOverflow.second.IsClip();
}

/* static */
bool TextOverflow::HasBlockEllipsis(nsIFrame* aBlockFrame) {
  nsBlockFrame* f = do_QueryFrame(aBlockFrame);
  return f && f->HasLineClampEllipsis();
}

static bool BlockCanHaveLineClampEllipsis(nsBlockFrame* aBlockFrame,
                                          bool aBeforeReflow) {
  if (aBeforeReflow) {
    return aBlockFrame->IsInLineClampContext();
  }
  return aBlockFrame->HasLineClampEllipsis();
}

static bool IsTextInputScrolledContent(nsIFrame* aFrame) {
  return aFrame &&
         aFrame->Style()->GetPseudoType() ==
             PseudoStyleType::MozScrolledContent &&
         aFrame->GetParent()->IsTextInputFrame();
}

/* static */
bool TextOverflow::CanHaveOverflowMarkers(nsBlockFrame* aBlockFrame,
                                          BeforeReflow aBeforeReflow) {
  if (BlockCanHaveLineClampEllipsis(aBlockFrame,
                                    aBeforeReflow == BeforeReflow::Yes)) {
    return true;
  }

  // Nothing to do for text-overflow:clip.
  if (HasClippedTextOverflow(aBlockFrame)) {
    return false;
  }

  // Some special-cases for form controls:
  //  * Skip the combobox button, because it would clip the drop-down arrow. The
  //    inner label inherits 'text-overflow' and does the right thing.
  //  * Similar story for <input>, ::placeholder and the control preview inherit
  //    text-overflow as needed.
  if (aBlockFrame->IsComboboxControlFrame() ||
      IsTextInputScrolledContent(aBlockFrame)) {
    return false;
  }

  // Make text-overflow: ellipsis work on the <input> editor.
  if (aBlockFrame->Style()->GetPseudoType() ==
          PseudoStyleType::MozTextControlEditingRoot &&
      MOZ_LIKELY(IsTextInputScrolledContent(aBlockFrame->GetParent()))) {
    MOZ_ASSERT(IsInlineAxisOverflowVisible(*aBlockFrame),
               "The control editing root must create overflow");
    auto* scc = static_cast<ScrollContainerFrame*>(
        aBlockFrame->GetParent()->GetParent());
    if (scc->GetScrollPosition() != nsPoint()) {
      return false;
    }
    if (scc->GetContent()->AsElement()->State().HasState(
            dom::ElementState::FOCUS)) {
      // If our input is focused, don't show the ellipsis either, usually this
      // is covered by the caret check below but when the caret is not visible
      // (the selection is not collapsed for example) this gives slightly more
      // predictable behavior.
      // TODO(emilio): Maybe do the same for contenteditable too?
      return false;
    }
  } else if (IsInlineAxisOverflowVisible(*aBlockFrame)) {
    // If overflow is visible in the inline axis, then nothing to do either.
    return false;
  }

  // Disable text-overflow if the caret is in a descendant.
  RefPtr<nsCaret> caret = aBlockFrame->PresShell()->GetActiveCaret();
  if (caret && caret->IsVisible()) {
    if (dom::Selection* sel = caret->GetSelection()) {
      auto* content = nsIContent::FromNodeOrNull(sel->GetFocusNode());
      if (content && content->IsShadowIncludingInclusiveDescendantOf(
                         aBlockFrame->GetContent())) {
        return false;
      }
    }
  }

  return true;
}

auto TextOverflow::CreateMarkers(const nsLineBox* aLine, bool aCreateIStart,
                                 bool aCreateIEnd,
                                 const LogicalRect& aInsideMarkersArea,
                                 const LogicalRect& aContentArea,
                                 uint32_t aLineNumber)
    -> AutoTArray<LineMarker, 2> {
  AutoTArray<LineMarker, 2> markers;
  if (!mBlock->IsVisibleForPainting()) {
    return markers;
  }

  const nsRect contentArea = aContentArea.GetPhysicalRect(mBlockWM, mBlockSize);
  auto addMarker = [&](const LogicalRect& aMarkerRect, const Marker& aMarker,
                       uint32_t aIndex) {
    LineMarker& marker = *markers.AppendElement();
    marker.mRect = aMarkerRect.GetPhysicalRect(mBlockWM, mBlockSize);
    marker.mClip = ClipMarker(contentArea, marker.mRect);
    marker.mAscent = aLine->GetLogicalAscent();
    marker.mString = aMarker.String() ? aMarker.String()->AsAtom() : nullptr;
    marker.mTextRun = aMarker.IsEllipsis() ? GetEllipsisTextRun() : nullptr;
    marker.mIndex = aIndex;
  };

  if (aCreateIStart) {
    LogicalRect markerLogicalRect(
        mBlockWM, aInsideMarkersArea.IStart(mBlockWM) - mIStart.mIntrinsicISize,
        aLine->BStart(), mIStart.mIntrinsicISize, aLine->BSize());
    addMarker(markerLogicalRect, mIStart, (aLineNumber << 1) + 0);
  }

  if (aCreateIEnd) {
    LogicalRect markerLogicalRect(mBlockWM, aInsideMarkersArea.IEnd(mBlockWM),
                                  aLine->BStart(), mIEnd.mIntrinsicISize,
                                  aLine->BSize());
    addMarker(markerLogicalRect, mIEnd, (aLineNumber << 1) + 1);
  }
  return markers;
}

void TextOverflow::AppendMarkerItems(nsDisplayListBuilder* aBuilder,
                                     const LineResult& aResult) {
  const nsPoint offset = aBuilder->ToReferenceFrame(mBlock);
  for (const LineMarker& marker : aResult.mMarkers) {
    DisplayListClipState::AutoSaveRestore clipState(aBuilder);
    if (marker.mClip) {
      clipState.ClipContentDescendants(*marker.mClip + offset);
    }
    mMarkerList.AppendNewToTopWithIndex<nsDisplayTextOverflowMarker>(
        aBuilder, mBlock, marker.mIndex, marker.mRect + offset, marker.mAscent,
        marker.mString, marker.mTextRun);
  }
}

gfxTextRun* TextOverflow::GetEllipsisTextRun() {
  if (!mEllipsisTextRun) {
    mEllipsisTextRun = MakeEllipsisTextRun(mBlock);
  }
  return mEllipsisTextRun;
}

void TextOverflow::Marker::SetupString(nsIFrame* aFrame) {
  if (mInitialized) {
    return;
  }

  // The block ellipsis takes priority over text-overflow on the line-clamp
  // boundary.
  if (IsEllipsis()) {
    RefPtr<gfxTextRun> textRun = MakeEllipsisTextRun(aFrame);
    if (textRun) {
      mISize = textRun->GetAdvanceWidth();
    } else {
      mISize = 0;
    }
  } else {
    const StyleAtomString* string = String();
    MOZ_ASSERT(string);
    UniquePtr<gfxContext> rc =
        aFrame->PresShell()->CreateReferenceRenderingContext();
    RefPtr<nsFontMetrics> fm =
        nsLayoutUtils::GetInflatedFontMetricsForFrame(aFrame);
    mISize = nsLayoutUtils::AppUnitWidthOfStringBidi(
        nsDependentAtomString(string->AsAtom()), aFrame, *fm, *rc);
  }
  mIntrinsicISize = mISize;
  mInitialized = true;
}

}  // namespace mozilla::css
