/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/CachedWrPath.h"

#include <algorithm>
#include <cmath>
#include <numbers>

#include "WrPathRecorder.h"
#include "mozilla/AppUnits.h"
#include "mozilla/webrender/WebRenderAPI.h"

namespace mozilla {

// The translation of aTransform, rounded to the app unit grid that the clip
// rects are aligned to.
static gfx::Point GridTranslation(const gfx::Matrix& aTransform) {
  const float auPerPx = float(AppUnitsPerCSSPixel());
  return gfx::Point(std::round(aTransform._31 * auPerPx) / auPerPx,
                    std::round(aTransform._32 * auPerPx) / auPerPx);
}

// The part of the translation of aTransform that is not on the grid.
static gfx::Point OffGridTranslation(const gfx::Matrix& aTransform) {
  return aTransform.GetTranslation() - GridTranslation(aTransform);
}

CachedWrPath::CachedWrPath(wr::WrPath* aPath, const wr::LayoutRect& aBounds,
                           const gfx::Matrix& aTransform,
                           const gfx::Size& aAntialiasOutset)
    : mPath(aPath),
      mBounds(aBounds),
      mClipRect(aPath ? WrPathRecorder::InflatedClipRect(aBounds, 0.0f,
                                                         aAntialiasOutset)
                      : wr::LayoutRect{}),
      mTransform(aTransform),
      mAntialiasOutset(aAntialiasOutset) {}

CachedWrPath::~CachedWrPath() {
  if (mPath) {
    wr_path_delete(mPath);
  }
}

bool CachedWrPath::Matches(const gfx::Matrix& aTransform,
                           const gfx::Size& aAntialiasOutset) const {
  return aAntialiasOutset == mAntialiasOutset && MatchesTransform(aTransform);
}

bool CachedWrPath::MatchesTransform(const gfx::Matrix& aTransform) const {
  return aTransform._11 == mTransform._11 && aTransform._12 == mTransform._12 &&
         aTransform._21 == mTransform._21 && aTransform._22 == mTransform._22 &&
         OffGridTranslation(aTransform) == OffGridTranslation(mTransform);
}

wr::LayoutVector2D CachedWrPath::TranslationTo(
    const gfx::Matrix& aTransform) const {
  const gfx::Point delta =
      GridTranslation(aTransform) - GridTranslation(mTransform);
  return wr::LayoutVector2D{delta.x, delta.y};
}

wr::LayoutRect CachedWrPath::ClipRect(const gfx::Matrix& aTransform) const {
  const wr::LayoutVector2D delta = TranslationTo(aTransform);
  return wr::LayoutRect{
      wr::LayoutPoint{mClipRect.min.x + delta.x, mClipRect.min.y + delta.y},
      wr::LayoutPoint{mClipRect.max.x + delta.x, mClipRect.max.y + delta.y}};
}

wr::WrClipId CachedWrPath::DefineClip(wr::DisplayListBuilder& aBuilder,
                                      wr::FillRule aFillRule,
                                      const gfx::Matrix& aTransform) const {
  MOZ_ASSERT(MatchesTransform(aTransform));
  if (!mPath || !MatchesTransform(aTransform)) {
    return aBuilder.DefineRectClip(Nothing(), wr::LayoutRect{});
  }
  const wr::LayoutRect rect = ClipRect(aTransform);
  return aBuilder.DefinePathClip(*mPath, rect, rect.min, aFillRule);
}

Maybe<CachedWrPath::StrokeClip> CachedWrPath::DefineStrokeClip(
    wr::DisplayListBuilder& aBuilder, const wr::StrokeStyle& aStyle,
    const gfx::Matrix& aTransform) const {
  MOZ_ASSERT(MatchesTransform(aTransform));
  if (!mPath || !MatchesTransform(aTransform) || !(aStyle.width > 0.0f) ||
      !std::isfinite(aStyle.width)) {
    return Nothing();
  }

  // How far the stroke can reach past the points: half of the width, scaled
  // by the miter limit for miter joins, and by sqrt(2) for the corners of
  // square caps.
  float reach = 1.0f;
  if (aStyle.line_join == wr::LineJoin::Miter ||
      aStyle.line_join == wr::LineJoin::MiterClip) {
    reach = std::max(reach, aStyle.miter_limit);
  }
  if (aStyle.line_cap == wr::LineCap::Square) {
    reach = std::max(reach, std::numbers::sqrt2_v<float>);
  }

  const wr::LayoutVector2D delta = TranslationTo(aTransform);
  const wr::LayoutRect rect = WrPathRecorder::InflatedClipRect(
      mBounds, aStyle.width * 0.5f * reach, mAntialiasOutset);
  const wr::LayoutPoint origin{mClipRect.min.x + delta.x,
                               mClipRect.min.y + delta.y};
  StrokeClip clip;
  clip.mRect = wr::LayoutRect{
      wr::LayoutPoint{rect.min.x + delta.x, rect.min.y + delta.y},
      wr::LayoutPoint{rect.max.x + delta.x, rect.max.y + delta.y}};
  clip.mClipId = aBuilder.DefineStrokeClip(*mPath, clip.mRect, origin, aStyle);
  return Some(clip);
}

}  // namespace mozilla
