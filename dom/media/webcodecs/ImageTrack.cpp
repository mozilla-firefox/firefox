/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/dom/ImageTrack.h"

#include "ImageContainer.h"
#include "mozilla/dom/ImageTrackList.h"
#include "mozilla/dom/WebCodecsUtils.h"
#include "mozilla/gfx/2D.h"
#include "mozilla/image/ImageUtils.h"

extern mozilla::LazyLogModule gWebCodecsLog;

namespace mozilla::dom {

NS_IMPL_CYCLE_COLLECTION_WRAPPERCACHE(ImageTrack, mParent, mTrackList,
                                      mDecodedFrames)
NS_IMPL_CYCLE_COLLECTING_ADDREF(ImageTrack)
NS_IMPL_CYCLE_COLLECTING_RELEASE(ImageTrack)
NS_INTERFACE_MAP_BEGIN_CYCLE_COLLECTION(ImageTrack)
  NS_WRAPPERCACHE_INTERFACE_MAP_ENTRY
  NS_INTERFACE_MAP_ENTRY(nsISupports)
NS_INTERFACE_MAP_END

ImageTrack::ImageTrack(ImageTrackList* aTrackList, int32_t aIndex,
                       nsTArray<ImageSize>&& aNativeSizes, bool aSelected,
                       bool aAnimated, uint32_t aFrameCount,
                       bool aFrameCountComplete, float aRepetitionCount)
    : mParent(aTrackList->GetParentObject()),
      mTrackList(aTrackList),
      mNativeSizes(std::move(aNativeSizes)),
      mFramesTimestamp(image::FrameTimeout::Zero()),
      mIndex(aIndex),
      mRepetitionCount(aRepetitionCount),
      mFrameCount(aFrameCount),
      mFrameCountComplete(aFrameCountComplete),
      mAnimated(aAnimated),
      mSelected(aSelected) {}

ImageTrack::~ImageTrack() = default;

void ImageTrack::Destroy() { mTrackList = nullptr; }

JSObject* ImageTrack::WrapObject(JSContext* aCx,
                                 JS::Handle<JSObject*> aGivenProto) {
  AssertIsOnOwningThread();
  return ImageTrack_Binding::Wrap(aCx, this, aGivenProto);
}

void ImageTrack::SetSelected(bool aSelected) {
  if (const RefPtr<ImageTrackList> trackList = mTrackList) {
    trackList->SetSelectedIndex(mIndex, aSelected);
  }
}

void ImageTrack::GetSizes(nsTArray<ImageSize>& aSizes) {
  aSizes = mNativeSizes.Clone();
}

void ImageTrack::OnFrameCountSuccess(
    const image::DecodeFrameCountResult& aResult) {
  MOZ_ASSERT_IF(mFrameCountComplete, mFrameCount == aResult.mFrameCount);
  MOZ_ASSERT_IF(!aResult.mFinished, !mFrameCountComplete);
  MOZ_ASSERT_IF(!mAnimated, aResult.mFrameCount <= 1);
  MOZ_ASSERT(aResult.mFrameCount >= mFrameCount);
  mFrameCount = aResult.mFrameCount;
  mFrameCountComplete = aResult.mFinished;
}

void ImageTrack::OnDecodeFramesSuccess(
    const image::DecodeFramesResult& aResult) {
  MOZ_LOG_FMT(gWebCodecsLog, LogLevel::Debug,
              "ImageTrack {} OnDecodeFramesSuccess -- decoded {} frames "
              "(finished {}), already had {} frames (finished {})",
              fmt::ptr(this), aResult.mFrames.Length(), aResult.mFinished,
              mDecodedFrames.Length(), mDecodedFramesComplete);

  mDecodedFramesComplete = aResult.mFinished;
  mDecodedFrames.SetCapacity(mDecodedFrames.Length() +
                             aResult.mFrames.Length());

  for (const auto& f : aResult.mFrames) {
    RefPtr<VideoFrame> frame = CreateNextFrame(f);
    mFramesTimestamp += f.mTimeout;
    if (frame) {
      mDecodedFrames.AppendElement(std::move(frame));
    }
  }
}

RefPtr<VideoFrame> ImageTrack::CreateNextFrame(
    const image::DecodedFrame& aFrame) const {
  VideoColorSpaceInternal colorSpace;
  gfx::IntSize size = aFrame.mSurface->GetSize();
  gfx::IntRect rect(gfx::IntPoint(0, 0), size);

  auto image = MakeRefPtr<layers::SourceSurfaceImage>(size, aFrame.mSurface);
  Maybe<VideoPixelFormat> format = GuessVideoPixelFormat(image);
  MOZ_ASSERT(format, "Unexpected format for image!");

  Maybe<uint64_t> duration;
  if (aFrame.mTimeout != image::FrameTimeout::Forever()) {
    duration =
        Some(static_cast<uint64_t>(aFrame.mTimeout.AsMilliseconds()) * 1000);
  }

  uint64_t timestamp = UINT64_MAX;
  if (mFramesTimestamp != image::FrameTimeout::Forever()) {
    timestamp = static_cast<uint64_t>(mFramesTimestamp.AsMilliseconds()) * 1000;
  }

  auto frame = VideoFrame::CreateFromImage(mParent, image, format, rect, size,
                                           duration, timestamp, colorSpace);
  if (frame.isErr()) {
    MOZ_LOG_FMT(gWebCodecsLog, LogLevel::Error,
                "ImageTrack {} rejected a decoded frame: {}", fmt::ptr(this),
                frame.inspectErr().Description());
    return nullptr;
  }
  return frame.unwrap();
}

}  // namespace mozilla::dom
