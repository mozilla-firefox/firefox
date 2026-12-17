/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef LAYOUT_PAINTING_WRPATHRECORDER_H_
#define LAYOUT_PAINTING_WRPATHRECORDER_H_

#include <limits>

#include "mozilla/Maybe.h"
#include "mozilla/gfx/2D.h"
#include "mozilla/webrender/WebRenderTypes.h"
#include "nsTArray.h"

namespace mozilla {
class CachedWrPath;
namespace wr {
class DisplayListBuilder;
}

// Records the commands of a path, to define a WebRender path clip with them.
class WrPathRecorder final : public gfx::PathBuilder {
 public:
  MOZ_DECLARE_REFCOUNTED_VIRTUAL_TYPENAME(WrPathRecorder, override)

  WrPathRecorder() : PathBuilder(gfx::FillRule::FILL_WINDING) {}

  void MoveTo(const gfx::Point& aPoint) override;
  void LineTo(const gfx::Point& aPoint) override;
  void BezierTo(const gfx::Point& aCP1, const gfx::Point& aCP2,
                const gfx::Point& aCP3) override;
  void QuadraticBezierTo(const gfx::Point& aCP1,
                         const gfx::Point& aCP2) override;
  void Close() override;
  void Arc(const gfx::Point& aOrigin, float aRadius, float aStartAngle,
           float aEndAngle, bool aAntiClockwise) override;

  // The commands are read from the recorder rather than from a Path.
  already_AddRefed<gfx::Path> Finish() override;

  void Reset(gfx::FillRule aFillRule) override;

  void Transform(const gfx::Matrix& aTransform) override;

  gfx::BackendType GetBackendType() const override {
    return gfx::BackendType::NONE;
  }

  bool IsActive() const override { return !mCommands.IsEmpty(); }

  // Whether the recorded path has no point or a non-finite point. Nothing is
  // inside of such a path.
  bool IsEmptyOrNonFinite() const { return mPoints.IsEmpty() || !mAllFinite; }

  // The rect that positions a clip to the inside of the recorded path. It
  // contains the path and aAntialiasOutset around it for the anti-aliasing,
  // with a separate outset on each axis.
  // Only valid if !IsEmptyOrNonFinite().
  wr::LayoutRect ClipRect(const gfx::Size& aAntialiasOutset) const {
    return InflatedClipRect(Bounds(), 0.0f, aAntialiasOutset);
  }

  // The rect that positions a path or stroke clip around points within
  // aBounds, inflated by aOutset on both axes plus aAntialiasOutset.
  static wr::LayoutRect InflatedClipRect(const wr::LayoutRect& aBounds,
                                         float aOutset,
                                         const gfx::Size& aAntialiasOutset);

  // The anti-aliasing outset for a path whose points are mapped to device
  // pixels by aToDevice: on each axis, how far one device pixel can reach in
  // the space of the points, rounded up to a power of two. The rounding lets
  // cached paths survive small scale changes, such as a pinch-zoom.
  static gfx::Size AntialiasOutset(const gfx::Matrix& aToDevice);

  // Applies aTransform to the recorded path and moves it into a CachedWrPath,
  // with the points relative to the origin of ClipRect(aAntialiasOutset).
  // aAntialiasOutset is in the space that aTransform maps to.
  already_AddRefed<CachedWrPath> TakeCachedPath(
      const gfx::Matrix& aTransform, const gfx::Size& aAntialiasOutset);

 private:
  wr::LayoutRect Bounds() const {
    return wr::LayoutRect{wr::LayoutPoint{mMin.x, mMin.y},
                          wr::LayoutPoint{mMax.x, mMax.y}};
  }
  // Makes the points relative to aRect's origin, and returns their bounds
  // relative to it.
  wr::LayoutRect MakeRelativeTo(const wr::LayoutRect& aRect);
  void BeginSubPath(const gfx::Point& aPoint);
  // Drawing after a Close() resumes from the closed sub-path's first point.
  void EnsureSubPath();
  void EndSubPath();
  void PushPoint(const gfx::Point& aPoint);
  void AccumulateBounds(const gfx::Point& aPoint);
  void ResetBounds();

  static constexpr float kInfinity = std::numeric_limits<float>::infinity();

  nsTArray<wr::PathCommand> mCommands;
  nsTArray<wr::LayoutPoint> mPoints;
  gfx::Point mMin{kInfinity, kInfinity};
  gfx::Point mMax{-kInfinity, -kInfinity};
  bool mAllFinite = true;
  bool mInSubPath = false;
};

}  // namespace mozilla

#endif  // LAYOUT_PAINTING_WRPATHRECORDER_H_
