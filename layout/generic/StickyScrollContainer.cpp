/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * compute sticky positioning, both during reflow and when the scrolling
 * container scrolls
 */

#include "StickyScrollContainer.h"

#include "PresShell.h"
#include "mozilla/OverflowChangedTracker.h"
#include "mozilla/ScrollContainerFrame.h"
#include "mozilla/ViewportFrame.h"
#include "mozilla/layers/LayersTypes.h"
#include "nsIFrame.h"
#include "nsIFrameInlines.h"
#include "nsLayoutUtils.h"
#include "nsPageContentFrame.h"

namespace mozilla {

StickyScrollContainer::StickyScrollContainer(
    ScrollContainerFrame* aScrollContainerFrame)
    : mOwnerFrame(aScrollContainerFrame) {}

StickyScrollContainer::StickyScrollContainer(ViewportFrame* aViewportFrame)
    : mOwnerFrame(aViewportFrame) {}

ScrollContainerFrame* StickyScrollContainer::ScrollContainer() const {
  return do_QueryFrame(mOwnerFrame);
}

static ScrollContainerFrame* GetScrollContainerForStickyFrame(
    const nsIFrame* aFrame) {
  return nsLayoutUtils::GetNearestScrollContainerFrame(
      aFrame->GetParent(), nsLayoutUtils::SCROLLABLE_SAME_DOC |
                               nsLayoutUtils::SCROLLABLE_STOP_AT_PAGE |
                               nsLayoutUtils::SCROLLABLE_INCLUDE_HIDDEN);
}

// Return the containing block of aFrame's nearest fixed-pos ancestor, or null
// if there is no such ancestor.
static ViewportFrame* GetFixedPosContainingBlockForStickyFrame(
    const nsIFrame* aFrame) {
  static_assert(std::is_base_of_v<ViewportFrame, nsPageContentFrame>,
                "The fixed-pos containing block in a paginated document is an "
                "nsPageContentFrame, which must inherit from ViewportFrame");

  for (const nsIFrame* f = aFrame; f; f = f->GetParent()) {
    if (f->StyleDisplay()->mPosition == StylePositionProperty::Fixed &&
        nsLayoutUtils::IsReallyFixedPos(f)) {
      return static_cast<ViewportFrame*>(f->GetParent());
    }
  }
  return nullptr;
}

StickyScrollContainer* StickyScrollContainer::GetOrCreateForFrame(
    nsIFrame* aFrame, IncludeFixedPosCB aIncludeFixedPosCB) {
  if (ScrollContainerFrame* scrollContainerFrame =
          GetScrollContainerForStickyFrame(aFrame)) {
    return &scrollContainerFrame->EnsureStickyContainer();
  }
  if (aIncludeFixedPosCB == IncludeFixedPosCB::Yes) {
    if (ViewportFrame* viewportFrame =
            GetFixedPosContainingBlockForStickyFrame(aFrame)) {
      return &viewportFrame->EnsureStickyContainer();
    }
  }
  return nullptr;
}

StickyScrollContainer* StickyScrollContainer::GetForFrame(
    const nsIFrame* aFrame, IncludeFixedPosCB aIncludeFixedPosCB) {
  if (ScrollContainerFrame* scrollContainerFrame =
          GetScrollContainerForStickyFrame(aFrame)) {
    return scrollContainerFrame->GetStickyContainer();
  }
  if (aIncludeFixedPosCB == IncludeFixedPosCB::Yes) {
    if (ViewportFrame* viewportFrame =
            GetFixedPosContainingBlockForStickyFrame(aFrame)) {
      return viewportFrame->GetStickyContainer();
    }
  }
  return nullptr;
}

bool StickyScrollContainer::CanBeStickyPositioned(const nsIFrame* aFrame) {
  // Sticky positioning has no effect on SVG internal frames and frames under
  // SVG resource elements, since they don't participate in the CSS box model.
  return !aFrame->HasAnyStateBits(NS_FRAME_IS_NONDISPLAY | NS_FRAME_SVG_LAYOUT);
}

bool StickyScrollContainer::UpdateShouldFlatten(bool aInViewTransitionCapture) {
  const bool shouldFlatten =
      aInViewTransitionCapture ||
      !ScrollContainer()->IsMaybeAsynchronouslyScrolled();
  // The flattening decision stored on the StickyScrollContainer is shared
  // by every sticky frame that it scrolls, so only store decisions which
  // apply to all of them. Being inside a view transition capture flattens
  // just the captured frame (which gets no display item at all), so
  // storing that decision would incorrectly flatten the container's other
  // sticky frames as well.
  if (!aInViewTransitionCapture) {
    mShouldFlatten = shouldFlatten;
  }
  return shouldFlatten;
}

void StickyScrollContainer::AddFrame(nsIFrame* aFrame) {
  MOZ_ASSERT(aFrame->IsStickyPositioned() && CanBeStickyPositioned(aFrame),
             "Sticky positioning doesn't apply to this frame, so it shouldn't "
             "be registered!");
  mFrames.Add(aFrame);
}

static nscoord ComputeStickySideOffset(Side aSide,
                                       const nsStylePosition& aPosition,
                                       nscoord aPercentBasis) {
  // Guaranteed to resolve any use of anchor function as invalid.
  const auto& side = aPosition.GetAnchorResolvedInset(
      aSide, AnchorPosOffsetResolutionParams::UseCBFrameSize(
                 {nullptr, StylePositionProperty::Sticky}));
  if (side->IsAuto()) {
    return NS_AUTOOFFSET;
  }
  return nsLayoutUtils::ComputeCBDependentValue(aPercentBasis,
                                                side->AsLengthPercentage());
}

static nsSize GetScrollContainerSize(
    const ScrollContainerFrame* aScrollContainer) {
  if (aScrollContainer->IsRootScrollFrameOfDocument() &&
      aScrollContainer->PresContext()->IsRootContentDocumentCrossProcess()) {
    return aScrollContainer->PresShell()->GetFixedViewportSize();
  }
  return aScrollContainer->GetScrolledFrameSize();
}

StickyScrollContainer::StickyScrollport
StickyScrollContainer::GetStickyScrollport() const {
  if (ScrollContainerFrame* scrollContainerFrame = ScrollContainer()) {
    nsIFrame* scrolledFrame = scrollContainerFrame->GetScrolledFrame();
    const nsMargin padding = scrolledFrame->GetUsedPadding();
    return {scrolledFrame,
            nsRect(nsPoint(padding.left, padding.top),
                   GetScrollContainerSize(scrollContainerFrame))};
  }
  // Sticky frames in a fixed-pos subtree have no scrollport. Use the fixed-pos
  // containing block instead.
  const ViewportFrame* fixedPosCB = do_QueryFrame(mOwnerFrame);
  MOZ_ASSERT(fixedPosCB,
             "The fixed-pos CB should be a ViewportFrame or a subclass!");
  return {fixedPosCB, fixedPosCB->GetContainingBlockAdjustedForScrollbars(
                          fixedPosCB->GetSize())};
}

void StickyScrollContainer::ComputeStickyOffsets(nsIFrame* aFrame) const {
  const nsSize scrollportSize = GetStickyScrollport().mRect.Size();
  nsMargin computedOffsets;
  const nsStylePosition* position = aFrame->StylePosition();

  computedOffsets.left =
      ComputeStickySideOffset(eSideLeft, *position, scrollportSize.width);
  computedOffsets.right =
      ComputeStickySideOffset(eSideRight, *position, scrollportSize.width);
  computedOffsets.top =
      ComputeStickySideOffset(eSideTop, *position, scrollportSize.height);
  computedOffsets.bottom =
      ComputeStickySideOffset(eSideBottom, *position, scrollportSize.height);

  aFrame->SetOrUpdateDeletableProperty(nsIFrame::ComputedOffsetProperty(),
                                       computedOffsets);
}

static constexpr nscoord gUnboundedNegative = nscoord_MIN / 2;
static constexpr nscoord gUnboundedExtent = nscoord_MAX;
static constexpr nscoord gUnboundedPositive =
    gUnboundedNegative + gUnboundedExtent;

StickyScrollContainer::StickyLimits StickyScrollContainer::ComputeStickyLimits(
    nsIFrame* aFrame, StickyLimitSpace aSpace) const {
  NS_ASSERTION(nsLayoutUtils::IsFirstContinuationOrIBSplitSibling(aFrame),
               "Can't sticky position individual continuations");

  const nsPoint scrollPosition = aSpace == StickyLimitSpace::IgnoreCurrentScroll
                                     ? nsPoint()
                                     : mScrollPosition;

  const nsRect unbounded(gUnboundedNegative, gUnboundedNegative,
                         gUnboundedExtent, gUnboundedExtent);
  StickyLimits limits{unbounded, unbounded};

  const nsMargin* computedOffsets =
      aFrame->GetProperty(nsIFrame::ComputedOffsetProperty());
  if (!computedOffsets) {
    // We haven't reflowed the scroll frame yet, so offsets haven't been
    // computed. Bail.
    return limits;
  }

  const StickyScrollport scrollport = GetStickyScrollport();
  nsIFrame* cbFrame = aFrame->GetContainingBlock();
  NS_ASSERTION(
      cbFrame == scrollport.mFrame ||
          nsLayoutUtils::IsProperAncestorFrame(scrollport.mFrame, cbFrame),
      "Scroll frame should be an ancestor of the containing block");

  nsRect rect =
      nsLayoutUtils::GetAllInFlowRectsUnion(aFrame, aFrame->GetParent());

  // FIXME(bug 1421660): Table row groups aren't supposed to be containing
  // blocks, but we treat them as such (maybe it's the right thing to do!).
  // Anyway, not having this basically disables position: sticky on table cells,
  // which would be really unfortunate, and doesn't match what other browsers
  // do.
  if (cbFrame != scrollport.mFrame && cbFrame->IsTableRowGroupFrame()) {
    cbFrame = cbFrame->GetContainingBlock();
  }

  // Containing block limits for the position of aFrame relative to its parent.
  // The margin box of the sticky element stays within the content box of the
  // containing-block element.
  if (cbFrame == scrollport.mFrame) {
    // cbFrame is the scrolledFrame, and it won't have continuations. Unlike the
    // else clause, we consider scrollable overflow rect because the union of
    // its in-flow rects doesn't include the scrollable overflow area. We need
    // to subtract the padding however, which _is_ included in the scrollable
    // area, since we want the content box.
    MOZ_ASSERT(cbFrame->GetUsedBorder() == nsMargin(),
               "How did the ::-moz-scrolled-frame end up with border?");
    limits.mContain = cbFrame->ScrollableOverflowRectRelativeToSelf();
    limits.mContain.Deflate(cbFrame->GetUsedPadding());
    nsLayoutUtils::TransformRect(cbFrame, aFrame->GetParent(), limits.mContain);
  } else {
    limits.mContain = nsLayoutUtils::GetAllInFlowRectsUnion(
        cbFrame, aFrame->GetParent(),
        nsLayoutUtils::GetAllInFlowRectsFlag::UseContentBox);
  }

  nsRect marginRect = nsLayoutUtils::GetAllInFlowRectsUnion(
      aFrame, aFrame->GetParent(),
      nsLayoutUtils::GetAllInFlowRectsFlag::UseMarginBoxWithAutoResolvedAsZero);

  // Deflate mContain by the difference between the union of aFrame's
  // continuations' margin boxes and the union of their border boxes, so that
  // by keeping aFrame within mContain, we keep the union of the margin boxes
  // within the containing block's content box.
  limits.mContain.Deflate(marginRect - rect);

  // Deflate mContain by the border-box size, to form a constraint on the
  // upper-left corner of aFrame and continuations.
  limits.mContain.Deflate(nsMargin(0, rect.width, rect.height, 0));

  const nsPoint offsetToScrollportFrame =
      aFrame->GetParent()->GetOffsetTo(scrollport.mFrame);
  StyleDirection direction = cbFrame->StyleVisibility()->mDirection;
  nsMargin effectiveOffsets = *computedOffsets;

  if (computedOffsets->top != NS_AUTOOFFSET &&
      computedOffsets->bottom != NS_AUTOOFFSET) {
    // Decrease the effective end-edge inset of the sticky view rectangle
    // when its height is less than the height of the border-box of the sticky
    // box.
    nscoord stickyViewHeight =
        scrollport.mRect.height - computedOffsets->TopBottom();
    if (rect.height > stickyViewHeight) {
      nscoord delta = rect.height - stickyViewHeight;
      effectiveOffsets.bottom -= delta;
    }
  }

  if (computedOffsets->left != NS_AUTOOFFSET &&
      computedOffsets->right != NS_AUTOOFFSET) {
    // Decrease the effective end-edge inset of the sticky view rectangle
    // when its width is less than the width of the border-box of the sticky
    // box.
    nscoord stickyViewWidth =
        scrollport.mRect.width - computedOffsets->LeftRight();
    if (rect.width > stickyViewWidth) {
      nscoord delta = rect.width - stickyViewWidth;
      if (direction == StyleDirection::Ltr) {
        effectiveOffsets.right -= delta;
      } else {
        effectiveOffsets.left -= delta;
      }
    }
  }

  // The limits have so far been computed for the "position" of the union of
  // aFrame and its continuations, but our consumers expect the limits to be
  // on the position of aFrame, so we need to shift the limits by the
  // difference.
  // - For |mContain| we're otherwise done, so we apply the offset directly.
  // - For |mStick| we apply the offset as part of setting |mStick| (applying
  //   it via `MoveBy` after we set |mStick| would trash any sentinel values).
  const nsPoint frameOffset = aFrame->GetPosition() - rect.TopLeft();

  limits.mContain.MoveBy(frameOffset);

  // Top
  if (computedOffsets->top != NS_AUTOOFFSET) {
    limits.mStick.SetTopEdge(scrollPosition.y + scrollport.mRect.y +
                             effectiveOffsets.top - offsetToScrollportFrame.y +
                             frameOffset.y);
  }

  // Bottom
  if (computedOffsets->bottom != NS_AUTOOFFSET) {
    limits.mStick.SetBottomEdge(scrollPosition.y + scrollport.mRect.YMost() -
                                effectiveOffsets.bottom - rect.height -
                                offsetToScrollportFrame.y + frameOffset.y);
  }

  // Left
  if (computedOffsets->left != NS_AUTOOFFSET) {
    limits.mStick.SetLeftEdge(scrollPosition.x + scrollport.mRect.x +
                              effectiveOffsets.left -
                              offsetToScrollportFrame.x + frameOffset.x);
  }

  // Right
  if (computedOffsets->right != NS_AUTOOFFSET) {
    limits.mStick.SetRightEdge(scrollPosition.x + scrollport.mRect.XMost() -
                               effectiveOffsets.right - rect.width -
                               offsetToScrollportFrame.x + frameOffset.x);
  }

  return limits;
}

nsPoint StickyScrollContainer::ComputePosition(nsIFrame* aFrame) const {
  return DoComputePosition(aFrame, StickyLimitSpace::RelativeToCurrentScroll);
}

nsPoint StickyScrollContainer::ComputePositionIgnoringScrolling(
    nsIFrame* aFrame) const {
  return DoComputePosition(aFrame, StickyLimitSpace::IgnoreCurrentScroll);
}

nsPoint StickyScrollContainer::DoComputePosition(
    nsIFrame* aFrame, StickyLimitSpace aSpace) const {
  const auto [stick, contain] = ComputeStickyLimits(aFrame, aSpace);

  nsPoint position = aFrame->GetNormalPosition();

  // For each sticky direction (top, bottom, left, right), move the frame along
  // the appropriate axis, based on the scroll position, but limit this to keep
  // the element's margin box within the containing block.
  position.y = std::max(position.y, std::min(stick.y, contain.YMost()));
  position.y = std::min(position.y, std::max(stick.YMost(), contain.y));
  position.x = std::max(position.x, std::min(stick.x, contain.XMost()));
  position.x = std::min(position.x, std::max(stick.XMost(), contain.x));

  return position;
}

nsPoint StickyScrollContainer::ComputeTranslationIgnoringScrolling(
    const nsIFrame* aFrame) const {
  nsIFrame* first = nsLayoutUtils::FirstContinuationOrIBSplitSibling(aFrame);
  return ComputePositionIgnoringScrolling(first) - first->GetNormalPosition();
}

bool StickyScrollContainer::IsStuckInYDirection(nsIFrame* aFrame) const {
  nsPoint position = ComputePosition(aFrame);
  return position.y != aFrame->GetNormalPosition().y;
}

void StickyScrollContainer::GetScrollRanges(nsIFrame* aFrame,
                                            nsRectAbsolute* aOuter,
                                            nsRectAbsolute* aInner) const {
  // We need to use the first in flow; continuation frames should not move
  // relative to each other and should get identical scroll ranges.
  // Also, ComputeStickyLimits requires this.
  nsIFrame* firstCont =
      nsLayoutUtils::FirstContinuationOrIBSplitSibling(aFrame);

  const auto [stickRect, containRect] = ComputeStickyLimits(firstCont);

  nsRectAbsolute stick = nsRectAbsolute::FromRect(stickRect);
  nsRectAbsolute contain = nsRectAbsolute::FromRect(containRect);

  aOuter->SetBox(gUnboundedNegative, gUnboundedNegative, gUnboundedPositive,
                 gUnboundedPositive);
  aInner->SetBox(gUnboundedNegative, gUnboundedNegative, gUnboundedPositive,
                 gUnboundedPositive);

  const nsPoint normalPosition = firstCont->GetNormalPosition();

  // Bottom and top
  if (stick.YMost() != gUnboundedPositive) {
    aOuter->SetTopEdge(contain.Y() - stick.YMost());
    aInner->SetTopEdge(normalPosition.y - stick.YMost());
  }

  if (stick.Y() != gUnboundedNegative) {
    aInner->SetBottomEdge(normalPosition.y - stick.Y());
    aOuter->SetBottomEdge(contain.YMost() - stick.Y());
  }

  // Right and left
  if (stick.XMost() != gUnboundedPositive) {
    aOuter->SetLeftEdge(contain.X() - stick.XMost());
    aInner->SetLeftEdge(normalPosition.x - stick.XMost());
  }

  if (stick.X() != gUnboundedNegative) {
    aInner->SetRightEdge(normalPosition.x - stick.X());
    aOuter->SetRightEdge(contain.XMost() - stick.X());
  }

  // Make sure |inner| does not extend outside of |outer|. (The consumers of
  // the Layers API, to which this information is propagated, expect this
  // invariant to hold.) The calculated value of |inner| can sometimes extend
  // outside of |outer|, for example due to margin collapsing, since
  // GetNormalPosition() returns the actual position after margin collapsing,
  // while |contain| is calculated based on the frame's GetUsedMargin() which
  // is pre-collapsing.
  // Note that this doesn't necessarily solve all problems stemming from
  // comparing pre- and post-collapsing margins (TODO: find a proper solution).
  *aInner = aInner->Intersect(*aOuter);
  if (aInner->IsEmpty()) {
    // This might happen if aInner didn't intersect aOuter at all initially,
    // in which case aInner is empty and outside aOuter. Make sure it doesn't
    // extend outside aOuter.
    *aInner = aInner->MoveInsideAndClamp(*aOuter);
  }
}

StickyScrollContainer::StickyScrollRanges
StickyScrollContainer::GetStickyScrollRangesForAxis(
    const nsIFrame* aFrame, layers::ScrollDirection aAxis) const {
  StickyScrollRanges result;

  nsIFrame* firstCont =
      nsLayoutUtils::FirstContinuationOrIBSplitSibling(aFrame);

  const nsMargin* computedOffsets =
      firstCont->GetProperty(nsIFrame::ComputedOffsetProperty());
  if (!computedOffsets) {
    return result;
  }

  const bool isVertical = aAxis == layers::ScrollDirection::eVertical;
  const nscoord startInset =
      isVertical ? computedOffsets->top : computedOffsets->left;
  const nscoord endInset =
      isVertical ? computedOffsets->bottom : computedOffsets->right;
  if (startInset == NS_AUTOOFFSET && endInset == NS_AUTOOFFSET) {
    return result;
  }

  const auto [stick, contain] =
      ComputeStickyLimits(firstCont, StickyLimitSpace::IgnoreCurrentScroll);

  const nsPoint normalPosition = firstCont->GetNormalPosition();
  const nscoord normal = isVertical ? normalPosition.y : normalPosition.x;

  // Sticking to a side begins/ends at the scroll offset where the
  // (scroll-invariant) stick edge reaches the frame's normal position.
  if (startInset != NS_AUTOOFFSET) {
    const nscoord stickStart = isVertical ? stick.Y() : stick.X();
    MOZ_ASSERT(stickStart != gUnboundedNegative,
               "A non-auto start inset implies a bounded stick edge");
    const nscoord containEnd = isVertical ? contain.YMost() : contain.XMost();
    result.mStartSide.emplace(StickyScrollRange{
        normal - stickStart, std::max(0, containEnd - normal)});
  }

  if (endInset != NS_AUTOOFFSET) {
    const nscoord stickEnd = isVertical ? stick.YMost() : stick.XMost();
    MOZ_ASSERT(stickEnd != gUnboundedPositive,
               "A non-auto end inset implies a bounded stick edge");
    const nscoord containStart = isVertical ? contain.Y() : contain.X();
    result.mEndSide.emplace(StickyScrollRange{
        normal - stickEnd, std::max(0, normal - containStart)});
  }

  if (result.mStartSide && result.mEndSide &&
      result.mEndSide->mScrollPosition > result.mStartSide->mScrollPosition) {
    MOZ_ASSERT_UNREACHABLE(
        "End-side sticking should end before start-side sticking begins");
    result = {};
  }

  return result;
}

void StickyScrollContainer::PositionContinuations(nsIFrame* aFrame) {
  NS_ASSERTION(nsLayoutUtils::IsFirstContinuationOrIBSplitSibling(aFrame),
               "Should be starting from the first continuation");
  bool hadProperty;
  const nsPoint normalPosition = aFrame->GetNormalPosition(&hadProperty);
  if (!hadProperty) {
    // We have no normal position to stick from. This happens when the frame
    // hasn't been reflowed yet, e.g. it's in a subtree whose contents are
    // skipped by content-visibility property.
    return;
  }

  // Move all continuation frames by the same amount.
  const nsPoint translation = ComputePosition(aFrame) - normalPosition;
  for (nsIFrame* cont = aFrame; cont;
       cont = nsLayoutUtils::GetNextContinuationOrIBSplitSibling(cont)) {
    cont->SetPosition(cont->GetNormalPosition() + translation);
  }
}

void StickyScrollContainer::UpdatePositions(nsPoint aScrollPosition,
                                            nsIFrame* aSubtreeRoot) {
  NS_ASSERTION(!aSubtreeRoot || aSubtreeRoot == mOwnerFrame,
               "If reflowing, should be reflowing our owner frame");
  mScrollPosition = aScrollPosition;

  OverflowChangedTracker oct;
  oct.SetSubtreeRoot(aSubtreeRoot);
  // We need to position ancestors before children, so iter from shallowest.
  for (nsIFrame* f : mFrames.IterFromShallowest()) {
    // mFrames only contains first continuations, because we only register
    // primary frames in nsIFrame::HandlePrimaryFrameStyleChange(), and extra
    // frames during frame construction.
    MOZ_ASSERT(nsLayoutUtils::IsFirstContinuationOrIBSplitSibling(f),
               "Only primary and extra frames should have been registered!");
    if (aSubtreeRoot) {
      // Reflowing the scroll frame, so recompute offsets.
      ComputeStickyOffsets(f);
    }
    PositionContinuations(f);

    f = f->GetParent();
    if (f != aSubtreeRoot) {
      for (nsIFrame* cont = f; cont;
           cont = nsLayoutUtils::GetNextContinuationOrIBSplitSibling(cont)) {
        oct.AddFrame(cont, OverflowChangedTracker::CHILDREN_CHANGED);
      }
    }
  }
  oct.Flush();
}

void StickyScrollContainer::MarkFramesForReflow() {
  PresShell* ps = mOwnerFrame->PresShell();
  for (nsIFrame* frame : mFrames.IterFromShallowest()) {
    ps->FrameNeedsReflow(frame, IntrinsicDirty::None, NS_FRAME_IS_DIRTY);
  }
}
}  // namespace mozilla
