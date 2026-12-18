/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "WindowSurfaceX11Image.h"

#include <X11/Xutil.h>

#include <bit>

#include "X11UndefineNone.h"
#include "gfxPlatform.h"
#include "mozilla/gfx/2D.h"
#include "mozilla/gfx/Logging.h"

namespace mozilla::widget {

using namespace mozilla::gfx;

WindowSurfaceX11Image::WindowSurfaceX11Image(Display* aDisplay, Window aWindow,
                                             Visual* aVisual,
                                             unsigned int aDepth)
    : WindowSurfaceX11(aDisplay, aWindow, aVisual, aDepth) {}

WindowSurfaceX11Image::~WindowSurfaceX11Image() {
  if (mGC) {
    XFreeGC(mDisplay, mGC);
  }
}

already_AddRefed<gfx::DrawTarget> WindowSurfaceX11Image::Lock(
    const LayoutDeviceIntRegion& aRegion) {
  if (mFormat == SurfaceFormat::UNKNOWN) {
    gfxCriticalNoteOnce << "Unsupported X11 visual, depth " << mDepth;
    return nullptr;
  }

  gfx::IntRect bounds = aRegion.GetBounds().ToUnknownRect();
  gfx::IntSize size(bounds.XMost(), bounds.YMost());

  if (!mImageSurface || !(size <= mImageSurface->GetSize())) {
    mImageSurface =
        Factory::CreateDataSourceSurface(size, mFormat, /* aZero = */ true);
    if (!mImageSurface) {
      return nullptr;
    }
  }

  // Report BGRX / RGBX as BGRA / RGBA to the draw target. The alpha channel
  // will be discarded when we put the image.
  SurfaceFormat format = mImageSurface->GetFormat();
  if (format == SurfaceFormat::B8G8R8X8) {
    format = SurfaceFormat::B8G8R8A8;
  } else if (format == SurfaceFormat::R8G8B8X8) {
    format = SurfaceFormat::R8G8B8A8;
  }

  return gfxPlatform::CreateDrawTargetForData(mImageSurface->GetData(),
                                              mImageSurface->GetSize(),
                                              mImageSurface->Stride(), format);
}

void WindowSurfaceX11Image::Commit(
    const LayoutDeviceIntRegion& aInvalidRegion) {
  if (!mImageSurface || aInvalidRegion.IsEmpty()) {
    return;
  }

  if (!mGC) {
    mGC = XCreateGC(mDisplay, mWindow, 0, nullptr);
    if (!mGC) {
      return;
    }
  }

  IntRect surfaceRect(IntPoint(), mImageSurface->GetSize());
  XImage* image = XCreateImage(
      mDisplay, mVisual, mDepth, ZPixmap, 0,
      reinterpret_cast<char*>(mImageSurface->GetData()), surfaceRect.width,
      surfaceRect.height, 32, mImageSurface->Stride());
  if (!image) {
    return;
  }
  // The 8888 formats have a fixed in-memory byte order, while the packed
  // _UINT16 / _UINT32 formats are stored in native endianness.
  const bool nativeByteOrder = mFormat == SurfaceFormat::R5G6B5_UINT16 ||
                               mFormat == SurfaceFormat::R10G10B10A2_UINT32 ||
                               mFormat == SurfaceFormat::R10G10B10X2_UINT32;
  image->byte_order = nativeByteOrder && std::endian::native == std::endian::big
                          ? MSBFirst
                          : LSBFirst;
  for (auto iter = aInvalidRegion.RectIter(); !iter.Done(); iter.Next()) {
    IntRect r = iter.Get().ToUnknownRect().Intersect(surfaceRect);
    if (!r.IsEmpty()) {
      XPutImage(mDisplay, mWindow, mGC, image, r.x, r.y, r.x, r.y, r.width,
                r.height);
    }
  }
  // The pixel data is owned by mImageSurface.
  image->data = nullptr;
  XDestroyImage(image);
  XFlush(mDisplay);
}

}  // namespace mozilla::widget
