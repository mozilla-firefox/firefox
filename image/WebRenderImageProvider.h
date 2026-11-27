/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef MOZILLA_IMAGE_WEBRENDERIMAGEPROVIDER_H_
#define MOZILLA_IMAGE_WEBRENDERIMAGEPROVIDER_H_

#include "mozilla/Maybe.h"
#include "mozilla/gfx/Rect.h"
#include "nsISupportsImpl.h"

namespace mozilla {
namespace layers {
class RenderRootStateManager;
}

namespace wr {
class IpcResourceUpdateQueue;
struct ExternalImageId;
struct ImageKey;
}  // namespace wr

namespace image {

class ImageResource;
using ImageProviderId = uint32_t;

// The parts of a stereoscopic image holding the views of the left and right
// eyes, as fractions of the image size.
struct StereoViews {
  gfx::Rect mLeftEye;
  gfx::Rect mRightEye;
  // How much wider and taller than their pixels the views are meant to be
  // shown, for views stored at half resolution.
  gfx::Size mViewScale = gfx::Size(1.0f, 1.0f);
  // Whether the image is laid out at the size of one view, as browsers that
  // only show the first image of the file do. Drawn otherwise than for each
  // eye, it then only shows the view of the left eye.
  bool mLaidOutAsOneView = false;
};

class WebRenderImageProvider {
 public:
  // Subclasses may or may not be XPCOM classes, so we just require that they
  // implement AddRef and Release.
  NS_INLINE_DECL_PURE_VIRTUAL_REFCOUNTING

  ImageProviderId GetProviderId() const { return mProviderId; }

  static ImageProviderId AllocateProviderId();

  /**
   * Generate an ImageKey for the given frame.
   * @param aSurface  The current frame. This should match what was cached via
   *                  SetCurrentFrame, but if it does not, it will need to
   *                  regenerate the cached ImageKey.
   */
  virtual nsresult UpdateKey(layers::RenderRootStateManager* aManager,
                             wr::IpcResourceUpdateQueue& aResources,
                             wr::ImageKey& aKey) {
    return NS_ERROR_NOT_AVAILABLE;
  }

  /**
   * Invalidate if a blob recording or simple surface provider (both are only
   * used by vector images), requiring it to be regenerated.
   */
  virtual void InvalidateSurface() {}

  /**
   * The views of the two eyes, if the provided frame is a stereoscopic pair.
   */
  virtual Maybe<StereoViews> GetStereoViews() const { return Nothing(); }

 protected:
  WebRenderImageProvider(const ImageResource* aImage);

 private:
  ImageProviderId mProviderId;
};

}  // namespace image
}  // namespace mozilla

#endif /* MOZILLA_IMAGE_WEBRENDERIMAGEPROVIDER_H_ */
