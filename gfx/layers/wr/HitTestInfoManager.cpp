/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "HitTestInfoManager.h"

#include "HitTestInfo.h"
#include "mozilla/gfx/CompositorHitTestInfo.h"
#include "mozilla/layers/ScrollableLayerGuid.h"
#include "nsDisplayList.h"

#define DEBUG_HITTEST_INFO 0
#if DEBUG_HITTEST_INFO
#  define HITTEST_INFO_LOG(...) printf_stderr(__VA_ARGS__)
#else
#  define HITTEST_INFO_LOG(...)
#endif

namespace mozilla::layers {

using ViewID = ScrollableLayerGuid::ViewID;

/**
 * TODO(miko): This used to be a performance bottle-neck, but it does not show
 * up in profiles anymore, see bugs 1424637 and 1424968.
 * A better way of doing this would be to store current app units per dev pixel
 * in wr::DisplayListBuilder, and update it whenever display items that separate
 * presshell boundaries are encountered.
 */
static int32_t GetAppUnitsFromDisplayItem(nsDisplayItem* aItem) {
  nsIFrame* frame = aItem->Frame();
  MOZ_ASSERT(frame);
  return frame->PresContext()->AppUnitsPerDevPixel();
}

HitTestInfoManager::HitTestInfoManager()
    : mFlags(gfx::CompositorHitTestInvisibleToHit),
      mViewId(ScrollableLayerGuid::NULL_SCROLL_ID),
      mSpaceAndClipChain(wr::InvalidScrollNodeWithChain()) {}

void HitTestInfoManager::Reset() {
  mArea = nsRect();
  mFlags = gfx::CompositorHitTestInvisibleToHit;
  mViewId = ScrollableLayerGuid::NULL_SCROLL_ID;
  mSpaceAndClipChain = wr::InvalidScrollNodeWithChain();

  HITTEST_INFO_LOG("* HitTestInfoManager::Reset\n");
}

bool HitTestInfoManager::ProcessItem(
    nsDisplayItem* aItem, wr::DisplayListBuilder& aBuilder,
    nsDisplayListBuilder* aDisplayListBuilder) {
  MOZ_ASSERT(aItem);

  HITTEST_INFO_LOG("* HitTestInfoManager::ProcessItem(%d, %s, has=%d)\n",
                   getpid(), aItem->Frame()->ListTag().get(),
                   aItem->HasHitTestInfo());

  if (MOZ_UNLIKELY(aItem->GetType() == DisplayItemType::TYPE_REMOTE)) {
    // Remote frames might contain hit-test-info items inside (but those
    // aren't processed by this process of course), so we can't optimize out the
    // next hit-test info item because it might be on top of the iframe.
    Reset();
  }

  if (!aItem->HasHitTestInfo()) {
    return false;
  }

  const HitTestInfo& hitTestInfo = aItem->GetHitTestInfo();
  const nsRect& area = hitTestInfo.Area();
  const gfx::CompositorHitTestInfo& flags = hitTestInfo.Info();

  const auto viewId =
      hitTestInfo.GetViewId(aBuilder, aItem->GetActiveScrolledRoot());
  const Maybe<SideBits> sideBits =
      aBuilder.GetContainingFixedPosSideBits(aItem->GetActiveScrolledRoot());
  return ProcessArea(area, flags, viewId, sideBits.valueOr(SideBits::eNone),
                     aItem->BackfaceIsHidden(),
                     GetAppUnitsFromDisplayItem(aItem), aBuilder);
}

bool HitTestInfoManager::ProcessArea(const nsRect& aArea,
                                     const gfx::CompositorHitTestInfo& aFlags,
                                     const ViewID& aViewId, SideBits aSideBits,
                                     bool aBackfaceHidden,
                                     int32_t aAppUnitsPerDevPixel,
                                     wr::DisplayListBuilder& aBuilder) {
  if (aFlags == gfx::CompositorHitTestInvisibleToHit || aArea.IsEmpty()) {
    return false;
  }

  const auto spaceAndClipChain = aBuilder.CurrentSpaceAndClipChain();

  if (!Update(aArea, aFlags, aViewId, spaceAndClipChain)) {
    // The previous hit test information is still valid.
    return false;
  }

  HITTEST_INFO_LOG("+ [%d, %d, %d, %d]: flags: 0x%x, viewId: %lu\n", aArea.x,
                   aArea.y, aArea.width, aArea.height, aFlags.serialize(),
                   aViewId);

  const LayoutDeviceRect devRect =
      LayoutDeviceRect::FromAppUnits(aArea, aAppUnitsPerDevPixel);
  const wr::LayoutRect rect = wr::ToLayoutRect(devRect);

  aBuilder.PushHitTest(rect, rect, !aBackfaceHidden, aViewId, aFlags,
                       aSideBits);

  return true;
}

void HitTestInfoManager::ProcessItemAsImage(
    nsDisplayItem* aItem, const wr::LayoutRect& aRect,
    wr::DisplayListBuilder& aBuilder,
    nsDisplayListBuilder* aDisplayListBuilder) {
  // Optimization: if the item has no children, we don't need to tell the
  // compositor about it because there isn't going to be anything inside it
  // that would produce a different hit-test result.
  if (!aItem->HasChildren()) {
    return;
  }
  const auto* asr = aItem->GetActiveScrolledRoot();
  SideBits sideBits =
      aBuilder.GetContainingFixedPosSideBits(asr).valueOr(SideBits::eNone);
  ProcessAreaAsImage(aRect, sideBits, aItem->BackfaceIsHidden(), aBuilder);
}

void HitTestInfoManager::ProcessAreaAsImage(const wr::LayoutRect& aRect,
                                            SideBits aSideBits,
                                            bool aBackfaceHidden,
                                            wr::DisplayListBuilder& aBuilder) {
  gfx::CompositorHitTestInfo hitInfo = mFlags;
  if (hitInfo.contains(gfx::CompositorHitTestFlags::eVisibleToHitTest)) {
    hitInfo += gfx::CompositorHitTestFlags::eIrregularArea;
  }
  aBuilder.PushHitTest(aRect, aRect, !aBackfaceHidden, mViewId, hitInfo,
                       aSideBits);
}

/**
 * Updates the current hit testing information if necessary.
 * Returns true if the hit testing information was changed.
 */
bool HitTestInfoManager::Update(const nsRect& aArea,
                                const gfx::CompositorHitTestInfo& aFlags,
                                const ViewID& aViewId,
                                const wr::WrSpaceAndClipChain& aSpaceAndClip) {
  if (mViewId == aViewId && mFlags == aFlags && mArea.Contains(aArea) &&
      mSpaceAndClipChain == aSpaceAndClip) {
    // The previous hit testing information can be reused.
    HITTEST_INFO_LOG("s [%d, %d, %d, %d]: flags: 0x%x, viewId: %lu\n", aArea.x,
                     aArea.y, aArea.width, aArea.height, aFlags.serialize(),
                     aViewId);
    return false;
  }

  mArea = aArea;
  mFlags = aFlags;
  mViewId = aViewId;
  mSpaceAndClipChain = aSpaceAndClip;
  return true;
}

}  // namespace mozilla::layers
