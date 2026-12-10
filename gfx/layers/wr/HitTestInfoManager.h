/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef GFX_HITTESTINFOMANAGER_H
#define GFX_HITTESTINFOMANAGER_H

#include "mozilla/gfx/CompositorHitTestInfo.h"
#include "mozilla/layers/ScrollableLayerGuid.h"
#include "mozilla/webrender/WebRenderAPI.h"
#include "nsRect.h"

namespace mozilla {

class nsDisplayItem;
class nsDisplayListBuilder;

namespace wr {
class DisplayListBuilder;
}

namespace layers {

/**
 * This class extracts the hit testing information (area, flags, ViewId) from
 * Gecko display items and pushes them into WebRender display list.
 *
 * The hit testing information is deduplicated: a new hit test item is only
 * added if the new area is not contained in the previous area, or if the flags,
 * ViewId, or current spatial id is different.
 */
class HitTestInfoManager {
 public:
  HitTestInfoManager();

  /**
   * Resets the previous hit testing information.
   */
  void Reset();

  /**
   * Extracts the hit testing information from |aItem|, and if necessary, adds
   * a new WebRender hit test item using |aBuilder|.
   *
   * Returns true if a hit test item was pushed.
   */
  bool ProcessItem(nsDisplayItem* aItem, wr::DisplayListBuilder& aBuilder,
                   nsDisplayListBuilder* aDisplayListBuilder);

  /**
   * Process an item which cannot create WebRender commands and needs to be
   * pushed as an image instead (WebRenderCommandBuilder::PushItemAsImage).
   * Such items need to produce, in addition to the image, a hit test item
   * with the eIrregularArea flag set, so that the compositor knows to defer
   * to the main thread for more detailed hit test information.
   */
  void ProcessItemAsImage(nsDisplayItem* aItem, const wr::LayoutRect& aRect,
                          wr::DisplayListBuilder& aBuilder,
                          nsDisplayListBuilder* aDisplayListBuilder);

  /**
   * ProcessItem without a display item: hit testing information with area
   * aArea (in aAppUnitsPerDevPixel units), flags aFlags, scroll target
   * aViewId and fixed-pos sides aSideBits. Returns true if a hit test item
   * was pushed.
   */
  bool ProcessArea(const nsRect& aArea,
                   const gfx::CompositorHitTestInfo& aFlags,
                   const ScrollableLayerGuid::ViewID& aViewId,
                   SideBits aSideBits, bool aBackfaceHidden,
                   int32_t aAppUnitsPerDevPixel,
                   wr::DisplayListBuilder& aBuilder);

  /**
   * ProcessItemAsImage without a display item, for an item with children
   * pushed as an image with rect aRect.
   */
  void ProcessAreaAsImage(const wr::LayoutRect& aRect, SideBits aSideBits,
                          bool aBackfaceHidden,
                          wr::DisplayListBuilder& aBuilder);

 private:
  bool Update(const nsRect& aArea, const gfx::CompositorHitTestInfo& aFlags,
              const ScrollableLayerGuid::ViewID& aViewId,
              const wr::WrSpaceAndClipChain& aSpaceAndClip);

  nsRect mArea;
  gfx::CompositorHitTestInfo mFlags;
  ScrollableLayerGuid::ViewID mViewId;
  wr::WrSpaceAndClipChain mSpaceAndClipChain;
};

}  // namespace layers
}  // namespace mozilla

#endif
