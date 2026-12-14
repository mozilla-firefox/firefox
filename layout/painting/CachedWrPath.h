/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef LAYOUT_PAINTING_CACHEDWRPATH_H_
#define LAYOUT_PAINTING_CACHEDWRPATH_H_

#include "mozilla/gfx/Matrix.h"
#include "mozilla/webrender/WebRenderTypes.h"
#include "nsISupportsImpl.h"

namespace mozilla {
class WrPathRecorder;
namespace wr {
class DisplayListBuilder;
}

// A path recorded by a WrPathRecorder, kept so that later display lists can
// push it again without rebuilding it.
//
// The path stays valid for transforms that only differ from the one it was
// recorded with by a translation on the app unit grid. The clips apply that
// translation themselves, so that a path that only moves, for example in
// scrolled content, is not recorded again.
class CachedWrPath final {
 public:
  NS_INLINE_DECL_REFCOUNTING(CachedWrPath)

  // Whether the path can be used with aTransform.
  bool Matches(const gfx::Matrix& aTransform) const;

  // Whether the recorded path has at least one point and only finite points.
  // Nothing is inside of an invalid path.
  bool IsValid() const { return !!mPath; }

  // The rect that positions the clip defined by DefineClip with aTransform. It
  // contains the path and its anti-aliasing. Only valid if IsValid().
  wr::LayoutRect ClipRect(const gfx::Matrix& aTransform) const;

  // Defines a clip to the inside of the path, mapped by aTransform.
  // Matches(aTransform) must be true.
  wr::WrClipId DefineClip(wr::DisplayListBuilder& aBuilder,
                          wr::FillRule aFillRule,
                          const gfx::Matrix& aTransform = gfx::Matrix()) const;

 private:
  friend class WrPathRecorder;

  // aPath is null if the recorded path is empty or not finite. aClipRect is
  // the clip rect for aTransform, and the points of aPath are relative to its
  // origin.
  CachedWrPath(wr::WrPath* aPath, const wr::LayoutRect& aClipRect,
               const gfx::Matrix& aTransform)
      : mPath(aPath), mClipRect(aClipRect), mTransform(aTransform) {}
  ~CachedWrPath();

  // The translation from mTransform to aTransform.
  wr::LayoutVector2D TranslationTo(const gfx::Matrix& aTransform) const;

  wr::WrPath* mPath;
  wr::LayoutRect mClipRect;
  gfx::Matrix mTransform;
};

}  // namespace mozilla

#endif  // LAYOUT_PAINTING_CACHEDWRPATH_H_
