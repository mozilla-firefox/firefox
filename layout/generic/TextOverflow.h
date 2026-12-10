/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef TextOverflow_h_
#define TextOverflow_h_

#include <algorithm>
#include <utility>

#include "mozilla/Likely.h"
#include "mozilla/Maybe.h"
#include "mozilla/UniquePtr.h"
#include "mozilla/WritingModes.h"
#include "nsDisplayList.h"
#include "nsTHashSet.h"

class nsBlockFrame;
class nsLineBox;

namespace mozilla {
class ScrollContainerFrame;

namespace css {

/**
 * A class for rendering CSS3 text-overflow.
 * Usage:
 *  1. allocate an object using WillProcessLines
 *  2. then call ProcessLine for each line you are building display lists for
 * Without a display list builder, allocate it with
 * WillProcessLines(nsBlockFrame*) and call ProcessLine(nsLineBox*, uint32_t)
 * for each line instead.
 *
 * Note that this class is non-reassignable; we don't want to be making
 * arbitrary copies. (But we do have a move constructor, since that's required
 * in order to be stored in Maybe<>).
 */
class TextOverflow final {
 private:
  /**
   * Private constructor, for internal use only. Client code should call
   * WillProcessLines(), which is basically the factory function for
   * TextOverflow instances.
   */
  explicit TextOverflow(nsBlockFrame*);

 public:
  ~TextOverflow() = default;

  /**
   * Allocate an object for text-overflow processing. (Factory function.)
   * @return nullptr if no processing is necessary.  The caller owns the object.
   */
  static UniquePtr<TextOverflow> WillProcessLines(
      nsDisplayListBuilder* aBuilder, nsBlockFrame*);
  // The same, when painting to the window without a display list builder.
  static UniquePtr<TextOverflow> WillProcessLines(nsBlockFrame*);

  /**
   * This is a factory-constructed non-reassignable class, so we delete nearly
   * all constructors and reassignment operators.  We only provide a
   * move-constructor for potential use with data structures that require it.
   */
  TextOverflow(TextOverflow&&) = default;

  TextOverflow() = delete;
  TextOverflow(const TextOverflow&) = delete;
  TextOverflow& operator=(const TextOverflow&) = delete;
  TextOverflow& operator=(TextOverflow&&) = delete;

  /**
   * Analyze the display lists for text overflow and what kind of item is at
   * the content edges.  Add display items for text-overflow markers as needed
   * and remove or clip items that would overlap a marker.
   */
  void ProcessLine(nsDisplayListBuilder* aBuilder,
                   const nsDisplayListSet& aLists, nsLineBox* aLine,
                   uint32_t aLineNumber);

  /**
   * Get the resulting text-overflow markers (the list may be empty).
   * @return a DisplayList containing any text-overflow markers.
   */
  nsDisplayList& GetMarkers() { return mMarkerList; }

  // Returns whether aBlockFrame has text-overflow:clip on both sides.
  static bool HasClippedTextOverflow(nsIFrame* aBlockFrame);

  // Returns whether aBlockFrame has a block ellipsis on one of its lines.
  static bool HasBlockEllipsis(nsIFrame* aBlockFrame);

  // Returns whether the given block frame needs analysis for text overflow.
  // The BeforeReflow flag indicates whether we can be faster and more precise
  // for line-clamp ellipsis (only returning true iff the block actually uses
  // it).
  enum class BeforeReflow : bool { No, Yes };
  static bool CanHaveOverflowMarkers(nsBlockFrame*,
                                     BeforeReflow = BeforeReflow::No);

  typedef nsTHashSet<nsIFrame*> FrameHashtable;

  // A text-overflow or line-clamp marker of a line, in the block's
  // coordinates.
  struct LineMarker {
    nsRect mRect;
    // If the marker is wider than the content area, the part of the marker
    // inside the content area, which is all of it that is drawn.
    Maybe<nsRect> mClip;
    nscoord mAscent = 0;
    const nsAtom* mString = nullptr;
    // Not owned: a text run of the TextOverflow is only valid while the
    // TextOverflow is alive.
    gfxTextRun* mTextRun = nullptr;
    // Unique index of the marker within the block, mainly for display list
    // building.
    uint32_t mIndex = 0;
  };

  struct LineResult {
    explicit LineResult(const mozilla::LogicalRect& aInsideMarkersArea)
        : mFramesToHide(64), mInsideMarkersArea(aInsideMarkersArea) {}
    FrameHashtable mFramesToHide;
    mozilla::LogicalRect mInsideMarkersArea;
    // Whether text is clipped at the inline start and end edges.
    bool mClipIStart = false;
    bool mClipIEnd = false;
    AutoTArray<LineMarker, 2> mMarkers;
  };

  /**
   * Analyze aLine for text overflow without a display list: the markers to
   * add, and the frames to hide or clip.
   * @return Nothing() if the line needs no markers.
   */
  Maybe<LineResult> ProcessLine(nsLineBox* aLine, uint32_t aLineNumber);

  // Whether items of aFrame are removed from the line.
  bool IsHidden(const LineResult& aResult, nsIFrame* aFrame) const;

  // Whether aFrame, or its nearest block ancestor if aFrame isn't a block, is
  // the block this TextOverflow is for.
  bool NearestBlockIsTextOverflowFrame(nsIFrame* aFrame) const;

  // The visible inline start and end edges of text frame aFrame, as for
  // nsDisplayText::VisIStartEdge and VisIEndEdge; 0 where nothing is clipped.
  std::pair<nscoord, nscoord> GetTextVisEdges(const LineResult& aResult,
                                              nsIFrame* aFrame) const;

  // aMarker.mRect is in aCtx's coordinates; aMarker.mClip is not applied.
  static void PaintMarker(gfxContext& aCtx, nsIFrame* aBlock,
                          const LineMarker& aMarker, const nsRect& aDirtyRect,
                          uint32_t aImageFlags);

 private:
  typedef mozilla::WritingMode WritingMode;
  typedef mozilla::LogicalRect LogicalRect;

  // Edges to align the IStart and IEnd markers to.
  struct AlignmentEdges {
    constexpr AlignmentEdges() = default;
    void AccumulateInner(WritingMode aWM, const LogicalRect& aRect) {
      if (MOZ_LIKELY(mAssignedInner)) {
        mIStart = std::min(mIStart, aRect.IStart(aWM));
        mIEnd = std::max(mIEnd, aRect.IEnd(aWM));
      } else {
        mIStart = aRect.IStart(aWM);
        mIEnd = aRect.IEnd(aWM);
        mAssignedInner = true;
      }
    }
    void AccumulateOuter(WritingMode aWM, const LogicalRect& aRect) {
      mIEndOuter =
          Some(std::max(mIEndOuter.valueOr(aRect.IEnd(aWM)), aRect.IEnd(aWM)));
    }
    nscoord ISize() { return mIEnd - mIStart; }

    // The outermost edges of all text and atomic inline-level frames that are
    // inside the area between the markers.
    nscoord mIStart = 0;
    nscoord mIEnd = 0;

    // The closest IEnd edge of all text and atomic inline-level frames that
    // fall completely before the IStart edge of the content area.  (Used to
    // align a block ellipsis when there are no visible frames to align to.)
    Maybe<nscoord> mIEndOuter;

    bool mAssignedInner = false;
  };

  struct InnerClipEdges {
    InnerClipEdges()
        : mIStart(0), mIEnd(0), mAssignedIStart(false), mAssignedIEnd(false) {}
    void AccumulateIStart(WritingMode aWM, const LogicalRect& aRect) {
      if (MOZ_LIKELY(mAssignedIStart)) {
        mIStart = std::max(mIStart, aRect.IStart(aWM));
      } else {
        mIStart = aRect.IStart(aWM);
        mAssignedIStart = true;
      }
    }
    void AccumulateIEnd(WritingMode aWM, const LogicalRect& aRect) {
      if (MOZ_LIKELY(mAssignedIEnd)) {
        mIEnd = std::min(mIEnd, aRect.IEnd(aWM));
      } else {
        mIEnd = aRect.IEnd(aWM);
        mAssignedIEnd = true;
      }
    }
    nscoord mIStart;
    nscoord mIEnd;
    bool mAssignedIStart;
    bool mAssignedIEnd;
  };

  LogicalRect GetLogicalScrollableOverflowRectRelativeToBlock(
      nsIFrame* aFrame) const;

  /**
   * Examines frames on the line to determine whether we should draw a left
   * and/or right marker, and if so, which frames should be completely hidden
   * and the bounds of what will be displayed between the markers.
   * @param aLine the line we're processing
   * @param aFramesToHide frames that should have their display items removed
   * @param aAlignmentEdges edges the markers will be aligned to, including
   *   the outermost edges of all text and atomic inline-level frames that
   *   are inside the content area, and the closest IEnd edge of such a frame
   *   outside the content area
   * @return the area inside which we should add any markers;
   *   this is the block's content area narrowed by any floats on this line.
   */
  LogicalRect ExamineLineFrames(nsLineBox* aLine, FrameHashtable* aFramesToHide,
                                AlignmentEdges* aAlignmentEdges);

  /**
   * LineHasOverflowingText calls this to analyze edges, both the block's
   * content edges and the hypothetical marker edges aligned at the block edges.
   * @param aFrame the descendant frame of mBlock that we're analyzing
   * @param aContentArea the block's content area
   * @param aInsideMarkersArea the rectangle between the markers
   * @param aFramesToHide frames that should have their display items removed
   * @param aAlignmentEdges edges the markers will be aligned to, including
   *   the outermost edges of all text and atomic inline-level frames that
   *   are inside the content area, and the closest IEnd edge of such a frame
   *   outside the content area
   * @param aFoundVisibleTextOrAtomic is set to true if a text or atomic
   *   inline-level frame is visible between the marker edges
   * @param aClippedMarkerEdges the innermost edges of all text and atomic
   *   inline-level frames that are clipped by the current marker width
   */
  void ExamineFrameSubtree(nsIFrame* aFrame, const LogicalRect& aContentArea,
                           const LogicalRect& aInsideMarkersArea,
                           FrameHashtable* aFramesToHide,
                           AlignmentEdges* aAlignmentEdges,
                           bool* aFoundVisibleTextOrAtomic,
                           InnerClipEdges* aClippedMarkerEdges);

  /**
   * ExamineFrameSubtree calls this to analyze a frame against the hypothetical
   * marker edges (aInsideMarkersArea) for text frames and atomic inline-level
   * elements.  A text frame adds its extent inside aInsideMarkersArea where
   * grapheme clusters are fully visible.  An atomic adds its border box if
   * it's fully inside aInsideMarkersArea, otherwise the frame is added to
   * aFramesToHide.
   * @param aFrame the descendant frame of mBlock that we're analyzing
   * @param aFrameType aFrame's frame type
   * @param aInsideMarkersArea the rectangle between the markers
   * @param aFramesToHide frames that should have their display items removed
   * @param aAlignmentEdges the outermost edges of all text and atomic
   *   inline-level frames that are inside the area between the markers
   *                       inside aInsideMarkersArea
   * @param aAlignmentEdges edges the markers will be aligned to, including
   *   the outermost edges of all text and atomic inline-level frames that
   *   are inside aInsideMarkersArea, and the closest IEnd edge of such a frame
   *   outside the content area
   * @param aFoundVisibleTextOrAtomic is set to true if a text or atomic
   *   inline-level frame is visible between the marker edges
   * @param aClippedMarkerEdges the innermost edges of all text and atomic
   *   inline-level frames that are clipped by the current marker width
   */
  void AnalyzeMarkerEdges(nsIFrame* aFrame, mozilla::LayoutFrameType aFrameType,
                          const LogicalRect& aInsideMarkersArea,
                          FrameHashtable* aFramesToHide,
                          AlignmentEdges* aAlignmentEdges,
                          bool* aFoundVisibleTextOrAtomic,
                          InnerClipEdges* aClippedMarkerEdges);

  /**
   * Clip or remove items given the final marker edges. ("clip" here just means
   * assigning mVisIStartEdge/mVisIEndEdge for any nsCharClipDisplayItem that
   * needs it; see nsDisplayList.h for a description of that item).
   * @param aResult the frames to hide and the area inside the markers
   */
  void PruneDisplayListContents(nsDisplayListBuilder* aBuilder,
                                nsDisplayList* aList,
                                const LineResult& aResult);

  /**
   * Create the markers of aLine.
   * @param aLine the line we're processing
   * @param aCreateIStart if true, create a marker on the inline start side
   * @param aCreateIEnd if true, create a marker on the inline end side
   * @param aInsideMarkersArea is the area inside the markers
   * @param aContentArea is the area inside which we should add the markers;
   *   this is the block's content area narrowed by any floats on this line.
   */
  AutoTArray<LineMarker, 2> CreateMarkers(const nsLineBox* aLine,
                                          bool aCreateIStart, bool aCreateIEnd,
                                          const LogicalRect& aInsideMarkersArea,
                                          const LogicalRect& aContentArea,
                                          uint32_t aLineNumber);
  // Adds aResult's markers to mMarkerList.
  void AppendMarkerItems(nsDisplayListBuilder* aBuilder,
                         const LineResult& aResult);

  gfxTextRun* GetEllipsisTextRun();

  LogicalRect mContentArea;
  nsBlockFrame* mBlock;
  ScrollContainerFrame* mScrollContainerFrame;
  nsDisplayList mMarkerList;
  nsSize mBlockSize;
  WritingMode mBlockWM;
  bool mCanHaveInlineAxisScrollbar;
  bool mAdjustForPixelSnapping;

  class Marker {
   public:
    void Init(const StyleTextOverflowSide& aStyle) {
      mInitialized = false;
      mISize = 0;
      mTextOverflowStyle = &aStyle;
      mIntrinsicISize = 0;
      mHasOverflow = false;
      mBlockEllipsis = nullptr;
      mActive = false;
      mEdgeAligned = false;
    }

    bool IsIStartSuppressed() { return mTextOverflowStyle->IsClip(); }
    bool IsIEndSuppressed() {
      if (mBlockEllipsis) {
        // if mBlockEllipsis is no-ellipis or otherwise invalid, it should be
        // suppressed.
        return !HasBlockEllipsis();
      }
      return IsIStartSuppressed();
    }

    /**
     * Setup the marker string and calculate its size, if not done already.
     */
    void SetupString(nsIFrame* aFrame);
    bool IsNeeded() const { return mHasOverflow || HasBlockEllipsis(); }
    void Reset() {
      mHasOverflow = false;
      mBlockEllipsis = nullptr;
      mEdgeAligned = false;
    }

    bool HasBlockEllipsis() const {
      if (!mBlockEllipsis || mBlockEllipsis->IsNoEllipsis()) {
        return false;
      }
      return !mBlockEllipsis->IsString() ||
             !mBlockEllipsis->AsString().AsAtom()->IsEmpty();
    }

    bool IsEllipsis() const {
      if (mBlockEllipsis) {
        return mBlockEllipsis->IsEllipsis();
      }
      return mTextOverflowStyle->IsEllipsis();
    }

    const StyleAtomString* String() const {
      if (mBlockEllipsis) {
        return mBlockEllipsis->IsString() ? &mBlockEllipsis->AsString()
                                          : nullptr;
      }
      return mTextOverflowStyle->IsString() ? &mTextOverflowStyle->AsString()
                                            : nullptr;
    }

    // The current width of the marker, the range is [0 .. mIntrinsicISize].
    nscoord mISize;
    // The intrinsic width of the marker.
    nscoord mIntrinsicISize;
    // The text-overflow style for this side. Ignored if we're rendering a
    // block ellipsis.
    const StyleTextOverflowSide* mTextOverflowStyle;
    // True if there is visible overflowing inline content on this side.
    bool mHasOverflow;
    // The block ellipsis style for this side. Null when we're rendering a
    // text-overflow.
    const StyleBlockEllipsis* mBlockEllipsis = nullptr;
    // True if mISize and mIntrinsicISize have been setup from style.
    bool mInitialized;
    // True if the style is not text-overflow:clip on this side and the marker
    // won't cause the line to become empty.
    bool mActive;
    // True if this marker is aligned to the edge of the content box, so that
    // when scrolling the marker doesn't jump around.
    bool mEdgeAligned;
  };

  Marker mIStart;  // the inline start marker
  Marker mIEnd;    // the inline end marker

  RefPtr<gfxTextRun> mEllipsisTextRun;
};

}  // namespace css
}  // namespace mozilla

#endif /* !defined(TextOverflow_h_) */
