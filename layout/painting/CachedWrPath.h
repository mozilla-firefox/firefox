/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef LAYOUT_PAINTING_CACHEDWRPATH_H_
#define LAYOUT_PAINTING_CACHEDWRPATH_H_

#include "mozilla/Maybe.h"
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

  // Whether the path can be used with aTransform and aAntialiasOutset.
  bool Matches(const gfx::Matrix& aTransform,
               const gfx::Size& aAntialiasOutset) const;

  // Whether the path can be used with aTransform, with the anti-aliasing
  // outset it was recorded with.
  bool MatchesTransform(const gfx::Matrix& aTransform) const;

  // Whether the recorded path has at least one point and only finite points.
  // Nothing is inside of an invalid path.
  bool IsValid() const { return !!mPath; }

  // The rect that positions the clip defined by DefineClip with aTransform. It
  // contains the path and its anti-aliasing. Only valid if IsValid().
  wr::LayoutRect ClipRect(const gfx::Matrix& aTransform) const;

  // Defines a clip to the inside of the path, mapped by aTransform.
  // MatchesTransform(aTransform) must be true.
  wr::WrClipId DefineClip(wr::DisplayListBuilder& aBuilder,
                          wr::FillRule aFillRule,
                          const gfx::Matrix& aTransform = gfx::Matrix()) const;

  struct StrokeClip {
    wr::WrClipId mClipId;
    // Contains the stroke.
    wr::LayoutRect mRect;
  };

  // Defines a clip to the stroke of the path, mapped by aTransform. It shares
  // the WebRender path of DefineClip, with a rect that also contains the
  // stroke. aStyle is in the space that aTransform maps to.
  // MatchesTransform(aTransform) must be true. Returns Nothing() if there is
  // nothing to stroke.
  Maybe<StrokeClip> DefineStrokeClip(wr::DisplayListBuilder& aBuilder,
                                     const wr::StrokeStyle& aStyle,
                                     const gfx::Matrix& aTransform) const;

 private:
  friend class WrPathRecorder;

  // aPath is null if the recorded path is empty or not finite. aBounds are the
  // bounds of the points after aTransform. aAntialiasOutset is the room left
  // around the path for its anti-aliasing, in the space aTransform maps to.
  CachedWrPath(wr::WrPath* aPath, const wr::LayoutRect& aBounds,
               const gfx::Matrix& aTransform,
               const gfx::Size& aAntialiasOutset);
  ~CachedWrPath();

  // The translation from mTransform to aTransform.
  wr::LayoutVector2D TranslationTo(const gfx::Matrix& aTransform) const;

  wr::WrPath* mPath;
  // The bounds of the recorded points, in the space that mTransform maps to.
  // They are not translated for later transforms: see TranslationTo.
  wr::LayoutRect mBounds;
  // The clip rect for mTransform. The points of mPath are relative to its
  // origin.
  wr::LayoutRect mClipRect;
  gfx::Matrix mTransform;
  // The room left around the path for its anti-aliasing in the clip rects, in
  // the space that mTransform maps to.
  gfx::Size mAntialiasOutset;
};

}  // namespace mozilla

#endif  // LAYOUT_PAINTING_CACHEDWRPATH_H_
