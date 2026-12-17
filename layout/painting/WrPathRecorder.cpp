/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "WrPathRecorder.h"

#include <algorithm>
#include <cmath>

#include "mozilla/AppUnits.h"
#include "mozilla/CachedWrPath.h"
#include "mozilla/gfx/PathHelpers.h"
#include "mozilla/webrender/WebRenderAPI.h"

namespace mozilla {

void WrPathRecorder::MoveTo(const gfx::Point& aPoint) {
  EndSubPath();
  BeginSubPath(aPoint);
}

void WrPathRecorder::LineTo(const gfx::Point& aPoint) {
  // Like in PathBuilderSkia, a line on an empty path only moves to its end.
  // ArcToBezier relies on this to start arcs without a MoveTo.
  if (mCommands.IsEmpty()) {
    MoveTo(aPoint);
    return;
  }
  EnsureSubPath();
  mCommands.AppendElement(wr::PathCommand::LineTo);
  PushPoint(aPoint);
  mCurrentPoint = aPoint;
}

void WrPathRecorder::BezierTo(const gfx::Point& aCP1, const gfx::Point& aCP2,
                              const gfx::Point& aCP3) {
  EnsureSubPath();
  mCommands.AppendElement(wr::PathCommand::CubicTo);
  PushPoint(aCP1);
  PushPoint(aCP2);
  PushPoint(aCP3);
  mCurrentPoint = aCP3;
}

void WrPathRecorder::QuadraticBezierTo(const gfx::Point& aCP1,
                                       const gfx::Point& aCP2) {
  EnsureSubPath();
  mCommands.AppendElement(wr::PathCommand::QuadraticTo);
  PushPoint(aCP1);
  PushPoint(aCP2);
  mCurrentPoint = aCP2;
}

void WrPathRecorder::Close() {
  if (mInSubPath) {
    mCommands.AppendElement(wr::PathCommand::Close);
    mInSubPath = false;
  }
  mCurrentPoint = mBeginPoint;
}

void WrPathRecorder::Arc(const gfx::Point& aOrigin, float aRadius,
                         float aStartAngle, float aEndAngle,
                         bool aAntiClockwise) {
  gfx::ArcToBezier(this, aOrigin, gfx::Size(aRadius, aRadius), aStartAngle,
                   aEndAngle, aAntiClockwise);
}

already_AddRefed<gfx::Path> WrPathRecorder::Finish() {
  EndSubPath();
  return nullptr;
}

void WrPathRecorder::Reset(gfx::FillRule aFillRule) {
  mCommands.Clear();
  mPoints.Clear();
  mInSubPath = false;
  ResetBounds();
  mFillRule = aFillRule;
}

void WrPathRecorder::Transform(const gfx::Matrix& aTransform) {
  ResetBounds();
  for (auto& point : mPoints) {
    gfx::Point p = aTransform.TransformPoint(gfx::Point(point.x, point.y));
    point = wr::LayoutPoint{p.x, p.y};
    AccumulateBounds(p);
  }
}

/* static */
wr::LayoutRect WrPathRecorder::InflatedClipRect(
    const wr::LayoutRect& aBounds, float aOutset,
    const gfx::Size& aAntialiasOutset) {
  // Path clips are positioned by a rect that also clips their content.
  // Inflate it so that it does not clip the path's anti-aliasing.
  // WebRender stores the origin of the path in app units, so it is aligned to
  // them: rounding it would move the path, by several device pixels under a
  // large scale.
  auto alignDown = [](float aValue) {
    const float auPerPx = float(AppUnitsPerCSSPixel());
    return std::floor(aValue * auPerPx) / auPerPx;
  };
  const float outsetX = aOutset + aAntialiasOutset.width;
  const float outsetY = aOutset + aAntialiasOutset.height;
  return wr::LayoutRect{
      wr::LayoutPoint{alignDown(aBounds.min.x - outsetX),
                      alignDown(aBounds.min.y - outsetY)},
      wr::LayoutPoint{aBounds.max.x + outsetX, aBounds.max.y + outsetY}};
}

/* static */
gfx::Size WrPathRecorder::AntialiasOutset(const gfx::Matrix& aToDevice) {
  gfx::Matrix toLocal = aToDevice;
  if (!toLocal.Invert()) {
    return gfx::Size(1.0f, 1.0f);
  }
  // A device vector d maps to the local vector (d.x * _11 + d.y * _21,
  // d.x * _12 + d.y * _22) of the inverse. Over the unit disc, each component
  // is at most the length of the matching column.
  auto roundedOr1 = [](float aValue) {
    const float rounded = std::exp2(std::ceil(std::log2(aValue)));
    return std::isfinite(rounded) && rounded > 0.0f ? rounded : 1.0f;
  };
  return gfx::Size(roundedOr1(std::hypot(toLocal._11, toLocal._21)),
                   roundedOr1(std::hypot(toLocal._12, toLocal._22)));
}

wr::LayoutRect WrPathRecorder::MakeRelativeTo(const wr::LayoutRect& aRect) {
  const gfx::Point origin(aRect.min.x, aRect.min.y);
  for (auto& point : mPoints) {
    point.x -= origin.x;
    point.y -= origin.y;
  }
  return wr::LayoutRect{wr::LayoutPoint{mMin.x - origin.x, mMin.y - origin.y},
                        wr::LayoutPoint{mMax.x - origin.x, mMax.y - origin.y}};
}

already_AddRefed<CachedWrPath> WrPathRecorder::TakeCachedPath(
    const gfx::Matrix& aTransform, const gfx::Size& aAntialiasOutset) {
  MOZ_ASSERT(!mInSubPath, "Finish() must be called first");
  Transform(aTransform);
  wr::WrPath* path = nullptr;
  const wr::LayoutRect bounds = Bounds();
  if (!IsEmptyOrNonFinite()) {
    const wr::LayoutRect aabb = MakeRelativeTo(ClipRect(aAntialiasOutset));
    path = wr_path_new(mCommands.Elements(), mCommands.Length(),
                       mPoints.Elements(), mPoints.Length(), aabb);
  }
  Reset(gfx::FillRule::FILL_WINDING);
  return do_AddRef(
      new CachedWrPath(path, bounds, aTransform, aAntialiasOutset));
}

void WrPathRecorder::BeginSubPath(const gfx::Point& aPoint) {
  mCommands.AppendElement(wr::PathCommand::Begin);
  PushPoint(aPoint);
  mInSubPath = true;
  mBeginPoint = aPoint;
  mCurrentPoint = aPoint;
}

void WrPathRecorder::EnsureSubPath() {
  if (!mInSubPath) {
    BeginSubPath(mCurrentPoint);
  }
}

void WrPathRecorder::EndSubPath() {
  if (mInSubPath) {
    mCommands.AppendElement(wr::PathCommand::End);
    mInSubPath = false;
  }
}

void WrPathRecorder::PushPoint(const gfx::Point& aPoint) {
  mPoints.AppendElement(wr::LayoutPoint{aPoint.x, aPoint.y});
  AccumulateBounds(aPoint);
}

void WrPathRecorder::AccumulateBounds(const gfx::Point& aPoint) {
  mMin.x = std::min(mMin.x, aPoint.x);
  mMin.y = std::min(mMin.y, aPoint.y);
  mMax.x = std::max(mMax.x, aPoint.x);
  mMax.y = std::max(mMax.y, aPoint.y);
  mAllFinite &= std::isfinite(aPoint.x) && std::isfinite(aPoint.y);
}

void WrPathRecorder::ResetBounds() {
  mMin = gfx::Point(kInfinity, kInfinity);
  mMax = gfx::Point(-kInfinity, -kInfinity);
  mAllFinite = true;
}

}  // namespace mozilla
